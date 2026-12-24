"""
Avisos directos del lector a la app: apenas se lee un pago se le cuenta al
servidor de la app (dashboard-web), sin esperar a que quede en la base.

Es un atajo, nunca un requisito. El pago se guarda en Neon igual que siempre, y
si un aviso no llega, la app lo encuentra en la base. Por eso nada de aqui puede
frenar ni tumbar al lector: los avisos salen por un hilo aparte, y si fallan
solo queda anotado en el log.

Cada aviso trae el estado completo y no "lo que paso": cuantas cosas se han
guardado desde que arranco el proceso y que pagos se leyeron y todavia no estan
en la base. Asi, si uno se pierde, el siguiente lo corrige solo. Si no hay
novedades sale uno cada 25 segundos, que le dice a la app que aqui hay alguien
mirando: mientras lleguen, la app no tiene que vigilar la base, y Neon puede
dormir aunque la app este abierta (dashboard-web/lib/lector.js).

La firma: cualquiera en internet puede escribirle a la direccion de la app, y un
pago inventado en la pantalla seria mercancia entregada sin cobrar. Cada aviso
va firmado con una clave que sale de la contrasena de la base, que las dos
partes ya tienen. La contrasena nunca viaja. La otra mitad esta en
dashboard-web/lib/firma.js.

Se prende con la variable APP_URL (la direccion de la app). Sin ella no se manda
nada y todo funciona como antes.
"""

import hashlib
import hmac
import json
import logging
import queue
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import unquote, urlsplit

from procesar_pagos import parsear_fecha, parsear_monto

SEGUNDOS_LATIDO = 25
SEGUNDOS_TIMEOUT = 5
SEGUNDOS_REINTENTO = 2
# La app no recibe avisos con mas de estos. Solo se juntarian tantos si la base
# llevara horas caida.
MAX_POR_GUARDAR = 50


def clave_de(conexion_str):
    """La clave para firmar, o None si la cadena de conexion no trae contrasena."""
    try:
        contrasena = urlsplit(conexion_str).password
    except ValueError:
        return None
    if not contrasena:
        return None
    return hmac.new(unquote(contrasena).encode(), b"avisos-directos", hashlib.sha256).digest()


def firmar(clave, cuerpo, momento):
    """La cabecera X-Firma: un codigo que sale de la clave, la hora y el contenido."""
    codigo = hmac.new(clave, f"{momento}.".encode() + cuerpo, hashlib.sha256).hexdigest()
    return f"t={momento},v1={codigo}"


def direccion(app_url):
    """A donde se mandan los avisos. Acepta la direccion como se copie del navegador."""
    app_url = (app_url or "").strip()
    if not app_url:
        return None
    partes = urlsplit(app_url if "://" in app_url else f"https://{app_url}")
    return f"{partes.scheme}://{partes.netloc}/api/aviso"


def pago_para_la_app(datos):
    """El pago tal como va a quedar en la base, o None si no se entiende completo
    (ese lo decide guardar_transaccion, como siempre)."""
    try:
        return {
            "numero": datos["Número de transacción"],
            "monto": parsear_monto(datos["Monto"]),
            "estado": datos["Estado"],
            "fechaHora": f"{parsear_fecha(datos['Fecha']):%Y-%m-%d %H:%M:%S}",
            "pagador": datos.get("Pagador"),
            "banco": datos.get("Banco"),
            "referencia": datos.get("Referencia"),
        }
    except (KeyError, ValueError):
        return None


class Avisador:
    def __init__(self, app_url, conexion_str):
        self._url, self._clave = direccion(app_url), clave_de(conexion_str)
        self.activo = bool(self._url and self._clave)
        # La hora de arranque distingue este proceso del que Railway este
        # apagando para reemplazarlo: la app le cree al mas nuevo.
        self._arranque = int(time.time() * 1000)
        self._turno = self._guardados = 0
        self._por_guardar = {}  # numero de transaccion -> pago
        self._ultimo = float("-inf")
        self._cola = queue.SimpleQueue()
        self._hilo = None
        self._recibe = None

    # --- Lo que usa el lector. Nada de esto espera a la red. ---

    def llego(self, datos):
        """Se leyo un pago y todavia no esta en la base. True si se aviso."""
        pago = pago_para_la_app(datos) if self.activo else None
        if not pago:
            return False
        self._por_guardar[pago["numero"]] = pago
        self._avisar()
        return True

    def guardado(self, numero=None):
        """Algo quedo en la base: ese pago, o una venta o un cierre del datafono."""
        self._por_guardar.pop(numero, None)
        self._guardados += 1
        self._avisar()

    def ya_estaba(self, numero):
        """El pago ya estaba en la base. Solo es noticia si se habia avisado."""
        if numero in self._por_guardar:
            self.guardado(numero)

    def sigo_aqui(self):
        """Se llama en cada mirada a Gmail; manda un latido si hace rato no sale nada.

        Lo llama el bucle principal y no un reloj aparte, a proposito: si ese
        bucle se cuelga, los latidos paran y la app vuelve a vigilar la base.
        """
        if time.monotonic() - self._ultimo >= SEGUNDOS_LATIDO:
            self._avisar()

    # --- Por dentro ---

    def _avisar(self):
        if not self.activo:
            return
        self._turno += 1
        self._ultimo = time.monotonic()
        self._cola.put(json.dumps({
            "arranque": self._arranque,
            "turno": self._turno,
            "guardados": self._guardados,
            "porGuardar": list(self._por_guardar.values())[-MAX_POR_GUARDAR:],
        }).encode())
        if self._hilo is None:
            self._hilo = threading.Thread(target=self._mandar_siempre, name="avisos", daemon=True)
            self._hilo.start()

    def _mandar_siempre(self):
        while True:
            cuerpo = self._cola.get()
            # Cada aviso trae el estado completo: si se juntaron varios, basta el ultimo.
            while not self._cola.empty():
                cuerpo = self._cola.get()
            if not self._mandar(cuerpo):
                time.sleep(SEGUNDOS_REINTENTO)
                if self._cola.empty():
                    self._mandar(cuerpo)

    def _mandar(self, cuerpo):
        problema = None
        try:
            pedido = urllib.request.Request(self._url, data=cuerpo, method="POST", headers={
                "Content-Type": "application/json",
                "X-Firma": firmar(self._clave, cuerpo, int(time.time())),
            })
            with urllib.request.urlopen(pedido, timeout=SEGUNDOS_TIMEOUT):
                pass
        except urllib.error.HTTPError as error:
            problema = f"contesto {error.code}"
            if error.code == 401:
                problema += ": revisa que NEON_CONEXION_STR sea la misma en los dos servicios"
        except Exception as error:
            problema = str(error) or type(error).__name__
        self._anotar(problema)
        return problema is None

    def _anotar(self, problema):
        """Una linea al empezar a funcionar y otra al dejar de hacerlo, no una por aviso."""
        recibe = problema is None
        if recibe == self._recibe:
            return
        self._recibe = recibe
        if recibe:
            logging.info("Avisos directos: la app los esta recibiendo.")
        else:
            logging.warning("Avisos directos: la app no los recibe (%s). Los pagos se guardan igual "
                            "y la app los ve en la base.", problema)
