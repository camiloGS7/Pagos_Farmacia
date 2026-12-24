"""Pruebas del vigilante (escuchar_pagos.py).

    python -m unittest test_escuchar.py

Hablan con un servidor IMAP minimo que corre en este mismo equipo, a traves de
la libreria de verdad (imapclient). Antes se usaba un Gmail de mentira escrito
a mano, que aceptaba un rango de UIDs en texto que la libreria rechaza: las
pruebas pasaban y en produccion cada pago tumbaba la vigilancia.
"""

import logging
import os
import re
import socketserver
import threading
import unittest
from contextlib import contextmanager
from unittest import mock

for variable in ("GMAIL_ACCOUNT", "GMAIL_APP_PASSWORD", "NEON_CONEXION_STR"):
    os.environ.setdefault(variable, "prueba")

from imapclient import IMAPClient  # noqa: E402
from imapclient.exceptions import LoginError  # noqa: E402

import escuchar_pagos as ep  # noqa: E402

OTRO = "otro@example.com"


def correo(de, numero="M1", monto="$ 12.500"):
    """Un correo con la forma de los de Nequi (la tabla detalleVenta)."""
    filas = "".join(f"<tr><th>{k}:</th><td>{v}</td></tr>" for k, v in (
        ("Monto", monto), ("Número de transacción", numero), ("Fecha", "23/12/2026 15:35:53"), ("Estado", "Aprobada"),
        ("Pagador", "Cliente De Prueba")))
    return (f"From: X <{de}>\r\nSubject: Prueba\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n"
            f"Content-Transfer-Encoding: 8bit\r\n\r\n<table class=\"detalleVenta\">{filas}</table>").encode()


class Bandeja(socketserver.ThreadingTCPServer):
    """Una bandeja que crece segun un guion: {numero de mirada: {uid: correo}}."""

    daemon_threads = allow_reuse_address = True

    def __init__(self, guion, atrasado=False):
        super().__init__(("127.0.0.1", 0), Sesion)
        self.guion, self.atrasado = guion, atrasado
        self.correos, self.leidos, self.bajados = {}, set(), []
        self.miradas = self.busquedas = 0
        self.numeracion = 1
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def conectar(self):
        cliente = IMAPClient("127.0.0.1", port=self.server_address[1], ssl=False, timeout=5)
        cliente.login("prueba", "prueba")
        return cliente


class Sesion(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"* OK listo\r\n")
        for linea in self.rfile:
            etiqueta, orden = linea.decode().rstrip("\r\n").split(" ", 1)
            verbo = orden.upper().removeprefix("UID ").split(" ")[0]
            for respuesta in getattr(self, verbo.lower(), lambda _: [])(orden):
                self.wfile.write(b"* " + respuesta + b"\r\n")
            self.wfile.write(f"{etiqueta} OK hecho\r\n".encode())
            if verbo == "LOGOUT":
                return

    def capability(self, _orden):
        return [b"CAPABILITY IMAP4REV1"]

    def select(self, _orden):
        b = self.server
        b.correos.update(b.guion.get(b.miradas, {}))
        b.miradas += 1
        return [b"%d EXISTS" % len(b.correos), b"OK [UIDVALIDITY %d] ok" % b.numeracion,
                b"OK [UIDNEXT %d] ok" % (max(b.correos, default=99) + 1)]

    def search(self, _orden):
        b = self.server
        b.busquedas += 1
        return [b"SEARCH" + b"".join(b" %d" % u for u in ([] if b.atrasado else sorted(b.correos)))]

    def fetch(self, orden):
        b = self.server
        conjunto = orden.split(" ")[2]
        pedidos = set()
        for parte in conjunto.split(","):
            a, _, z = parte.partition(":")
            pedidos.update(range(int(a), int(z or a) + 1))
        for i, uid in enumerate(sorted(pedidos & b.correos.keys()), 1):
            crudo = b.correos[uid]
            if "HEADER.FIELDS" in orden:
                llave, crudo = b"BODY[HEADER.FIELDS (FROM)]", re.match(rb"From: .*?\r\n", crudo)[0] + b"\r\n"
            else:
                llave = b"BODY[]"
                b.bajados.append(uid)
            yield (b"%d FETCH (UID %d INTERNALDATE \"23-Dec-2026 15:35:54 -0500\" %s {%d}\r\n%s)"
                   % (i, uid, llave, len(crudo), crudo))

    def store(self, orden):
        self.server.leidos.add(int(orden.split(" ")[2]))
        return []


class Basta(Exception):
    """Corta el bucle infinito al acabarse el guion."""


class ConBandeja(unittest.TestCase):
    def setUp(self):
        logging.disable(logging.CRITICAL)
        self.addCleanup(logging.disable, logging.NOTSET)

    def bandeja(self, guion, **opciones):
        b = Bandeja(guion, **opciones)
        self.addCleanup(b.server_close)
        self.addCleanup(b.shutdown)
        return b

    def vigilar(self, bandeja, miradas, memoria=None, segundos_por_mirada=2):
        """Corre el bucle de verdad ese numero de miradas mas."""
        reloj, tope = [0], bandeja.miradas + miradas
        cliente = bandeja.conectar()
        self.addCleanup(ep.cerrar, cliente, despedirse=False)

        def dormir(_s):
            if bandeja.miradas > tope:
                raise Basta
            reloj[0] += segundos_por_mirada

        with mock.patch.object(ep.time, "sleep", dormir), \
                mock.patch.object(ep.time, "monotonic", lambda: reloj[0]), \
                self.assertRaises(Basta):
            ep.vigilar(cliente, {} if memoria is None else memoria)


class Mirar(ConBandeja):
    """Que correos se mandan a procesar, y cuando."""

    def correr(self, bandeja, miradas, **opciones):
        tandas = []

        def tanda(_cliente, uids, motivo, resueltos):
            nuevos = [u for u in uids if u not in resueltos]
            if nuevos:
                tandas.append((motivo, nuevos))
                resueltos.update(nuevos)

        with mock.patch.object(ep, "procesar_tanda", tanda):
            self.vigilar(bandeja, miradas, **opciones)
        return tandas

    def test_ve_el_pago_en_la_siguiente_mirada(self):
        b = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI)}, 4: {101: correo(ep.REMITENTE_NEQUI), 102: correo(OTRO)},
                          5: {103: correo(ep.REMITENTE_BOLD.upper())}})
        self.assertEqual(self.correr(b, 8), [("al conectar", [100]), ("correo nuevo", [101]), ("correo nuevo", [103])])

    def test_no_depende_del_buscador_de_gmail(self):
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI)}}, atrasado=True)
        self.assertEqual(self.correr(b, 5), [("correo nuevo", [100])])

    def test_repasa_la_ventana_cada_dos_minutos(self):
        b = self.bandeja({})
        self.correr(b, 5, segundos_por_mirada=ep.SEGUNDOS_REPASO)
        self.assertGreaterEqual(b.busquedas, 4)


class Guardar(ConBandeja):
    """El camino completo, menos la base: mirar, bajar, leer, guardar, marcar."""

    def setUp(self):
        super().setUp()
        self.guardados = []
        base = mock.MagicMock()
        for nombre, valor in (("base_de_datos", lambda: base), ("numeros_ya_guardados", lambda _: set()),
                              ("guardar_transaccion", lambda _, d: self.guardados.append(d["Número de transacción"]) or True)):
            parche = mock.patch.object(ep, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)
        parche = mock.patch.object(ep.bold, "tablas_listas", lambda _: False)
        parche.start()
        self.addCleanup(parche.stop)

    def test_guarda_el_pago_y_lo_marca_como_leido(self):
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M7"), 101: correo(OTRO, "M8")}})
        self.vigilar(b, 5)
        self.assertEqual((self.guardados, b.leidos), (["M7"], {100}))

    def test_primero_el_mas_nuevo(self):
        b = self.bandeja({0: {100 + i: correo(ep.REMITENTE_NEQUI, f"M{i}") for i in range(3)}})
        self.vigilar(b, 3)
        self.assertEqual(self.guardados, ["M2", "M1", "M0"])

    def test_al_reconectar_solo_baja_lo_nuevo(self):
        b, memoria = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI, "M0")}}), {}
        self.vigilar(b, 3, memoria)
        b.correos[101] = correo(ep.REMITENTE_NEQUI, "M1")
        self.vigilar(b, 3, memoria)
        self.assertEqual((b.bajados, self.guardados), ([100, 101], ["M0", "M1"]))

    def test_si_gmail_renumera_la_bandeja_se_revisa_todo(self):
        b, memoria = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI, "M0")}}), {}
        self.vigilar(b, 3, memoria)
        b.numeracion, b.correos = 2, {100: correo(ep.REMITENTE_NEQUI, "M9")}
        self.vigilar(b, 3, memoria)
        self.assertEqual(self.guardados, ["M0", "M9"])

    def test_un_correo_que_no_reconoce_se_mira_una_sola_vez(self):
        """Reintentarlo en cada repaso no dejaba dormir a la base."""
        raro = correo(ep.REMITENTE_NEQUI, "M1").replace(b"detalleVenta", b"otraTabla")
        sin_html = (f"From: X <{ep.REMITENTE_NEQUI}>\r\nContent-Type: multipart/mixed; boundary=x\r\n\r\n"
                    "--x\r\nContent-Type: text/plain\r\n\r\nHola\r\n--x--\r\n").encode()
        b = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI, "M0")}, 3: {101: raro, 102: sin_html}})
        with mock.patch.object(ep, "base_de_datos", mock.Mock(side_effect=ep.base_de_datos)) as abrir:
            self.vigilar(b, 12, segundos_por_mirada=ep.SEGUNDOS_REPASO)
        self.assertEqual((sorted(b.bajados), b.leidos, abrir.call_count), ([100, 101, 102], {100}, 2))

    def test_lo_que_no_se_pudo_guardar_se_reintenta_en_el_repaso(self):
        b = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI, "M0")}})
        with mock.patch.object(ep, "guardar_transaccion", side_effect=[False, True]) as guardar:
            self.vigilar(b, 8, segundos_por_mirada=ep.SEGUNDOS_REPASO)
        self.assertEqual((guardar.call_count, b.leidos), (2, {100}))

    def test_sin_correos_pendientes_no_abre_la_base(self):
        with mock.patch.object(ep, "base_de_datos", side_effect=AssertionError("abrio la base")):
            ep.procesar_tanda(None, [1, 2], "repaso", {1, 2})


class AvisarALaApp(ConBandeja):
    """El pago sale en pantalla antes de quedar en la base, sin estorbarle."""

    def setUp(self):
        super().setUp()
        self.pasos, self.ya, self.falla = [], set(), []
        anotar = self.pasos.append
        self.app = mock.Mock(activo=True)
        self.app.llego.side_effect = lambda d: anotar(f"avisar {d['Número de transacción']}") or True
        self.app.guardado.side_effect = lambda n=None: anotar(f"avisar que se guardo {n}")

        @contextmanager
        def base():
            anotar("abrir la base")
            yield mock.MagicMock()

        def guardar(_base, datos):
            if self.falla:
                raise self.falla.pop()
            anotar(f"guardar {datos['Número de transacción']}")
            return True

        for objeto, nombre, valor in ((ep, "app", self.app), (ep, "base_de_datos", base), (ep, "guardar_transaccion", guardar),
                                      (ep, "numeros_ya_guardados", lambda _: self.ya), (ep.bold, "tablas_listas", lambda _: True),
                                      (ep.bold, "ids_ya_guardados", lambda _: set()),
                                      (ep.bold, "procesar_mensaje", lambda *_: (True, anotar("guardar datafono") is None))):
            parche = mock.patch.object(objeto, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)

    def test_avisa_antes_de_abrir_la_base(self):
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M1"), 101: correo(ep.REMITENTE_NEQUI, "M2")}})
        self.vigilar(b, 5)
        self.assertEqual(self.pasos, ["avisar M2", "avisar M1", "abrir la base", "guardar M2", "avisar que se guardo M2",
                                      "guardar M1", "avisar que se guardo M1"])
        self.assertEqual((sorted(b.bajados), b.leidos), ([100, 101], {100, 101}), "cada correo se baja una sola vez")

    def test_al_conectar_le_pregunta_primero_a_la_base(self):
        self.ya.add("M1")
        b = self.bandeja({0: {100: correo(ep.REMITENTE_NEQUI, "M1"), 101: correo(ep.REMITENTE_NEQUI, "M2")}})
        self.vigilar(b, 3)
        self.assertEqual(self.pasos, ["abrir la base", "guardar M2", "avisar que se guardo M2"])

    def test_el_datafono_avisa_cuando_ya_quedo_guardado(self):
        b = self.bandeja({3: {100: correo(ep.REMITENTE_BOLD)}})
        self.vigilar(b, 5)
        self.assertEqual(self.pasos, ["abrir la base", "guardar datafono", "avisar que se guardo None"])

    def test_si_el_aviso_falla_el_pago_se_guarda_igual(self):
        self.app.llego.side_effect = RuntimeError("algo raro")
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M1")}})
        self.vigilar(b, 5)
        self.assertEqual((self.pasos, b.leidos), (["abrir la base", "guardar M1", "avisar que se guardo M1"], {100}))

    def test_un_pago_que_ya_estaba_no_queda_como_pendiente(self):
        self.ya.add("M1")
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M1")}})
        self.vigilar(b, 5)
        self.app.ya_estaba.assert_called_once_with("M1")
        self.assertEqual((self.pasos, b.leidos), (["avisar M1", "abrir la base"], {100}))

    def test_si_no_se_pudo_guardar_no_dice_que_si(self):
        self.falla.append(RuntimeError("base caida"))
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M1")}})
        self.vigilar(b, 5)
        self.assertEqual((self.pasos, b.leidos), (["avisar M1", "abrir la base"], set()))

    def test_dice_que_sigue_aqui_en_cada_mirada(self):
        self.vigilar(self.bandeja({}), 5)
        self.assertGreaterEqual(self.app.sigo_aqui.call_count, 4)

    def test_sin_app_url_todo_es_como_antes(self):
        self.app.activo = False
        b = self.bandeja({3: {100: correo(ep.REMITENTE_NEQUI, "M1")}})
        self.vigilar(b, 5)
        self.app.llego.assert_not_called()
        self.assertEqual(self.pasos[:2], ["abrir la base", "guardar M1"])


class Reconectar(unittest.TestCase):
    def setUp(self):
        logging.disable(logging.CRITICAL)
        self.addCleanup(logging.disable, logging.NOTSET)

    def esperas(self, *caidas):
        """Corre el bucle con esas caidas: (segundos que duro la conexion, error)."""
        esperas, reloj, pendientes = [], [0], list(caidas)

        def vigilar(_cliente, _memoria):
            if not pendientes:
                raise ep.ParadaSolicitada("fin")
            duro, error = pendientes.pop(0)
            reloj[0] += duro
            raise error

        with mock.patch.object(ep, "conectar", mock.MagicMock()), mock.patch.object(ep, "vigilar", vigilar), \
                mock.patch.object(ep.time, "sleep", esperas.append), \
                mock.patch.object(ep.time, "monotonic", lambda: reloj[0]), \
                self.assertRaises(ep.ParadaSolicitada):
            ep.bucle_principal()
        return esperas

    def test_un_corte_suelto_se_repone_en_un_segundo(self):
        corte = (3600, ConnectionError("socket cerrado"))
        self.assertEqual(self.esperas(corte, corte, corte), [1, 1, 1])

    def test_si_falla_seguido_va_esperando_mas(self):
        self.assertEqual(self.esperas(*[(0, ConnectionError("x"))] * 10), [1, 2, 4, 8, 16, 32, 64, 128, 256, 300])

    def test_si_gmail_pide_calma_se_espera_mas(self):
        self.assertEqual(self.esperas((3600, Exception("[OVERQUOTA] Account exceeded command or bandwidth limits"))), [300])

    def test_un_rechazo_pasajero_al_entrar_se_reintenta(self):
        self.assertEqual(self.esperas((0, LoginError("[UNAVAILABLE] Temporary System Error"))), [1])

    def test_una_clave_mala_apaga_el_lector(self):
        with mock.patch.object(ep, "conectar", side_effect=LoginError("[AUTHENTICATIONFAILED] Invalid credentials (Failure)")), \
                self.assertRaises(SystemExit):
            ep.bucle_principal()


if __name__ == "__main__":
    unittest.main()
