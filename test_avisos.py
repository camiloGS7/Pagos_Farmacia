"""Pruebas de los avisos directos a la app (avisos.py).

    python -m unittest test_avisos.py

Hablan con un servidor web minimo que corre en este mismo equipo.
"""

import json
import logging
import os
import queue
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

for variable in ("GMAIL_ACCOUNT", "GMAIL_APP_PASSWORD", "NEON_CONEXION_STR"):
    os.environ.setdefault(variable, "prueba")

import avisos  # noqa: E402

# Que el log no ensucie la salida, ni el de un hilo que siga vivo al acabar su prueba. assertLogs lo ve igual.
logging.getLogger().addHandler(logging.NullHandler())

CONEXION = "postgresql://farmacia:clave-de-prueba@localhost/base?sslmode=require"
DATOS = {
    "Monto": "$ 12.500", "Número de transacción": "M1", "Fecha": "23/12/2026 15:35:53", "Estado": "Aprobada",
    "Pagador": "Señora De Prueba", "Banco": "Nequi",
}


class App(HTTPServer):
    """La app: anota cada aviso y contesta lo que diga `respuestas` (204 si no dice nada)."""

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Peticion)
        self.recibidos, self.respuestas = queue.Queue(), []
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_address[1]}"

    def aviso(self):
        ruta, firma, cuerpo = self.recibidos.get(timeout=3)
        return ruta, firma, cuerpo, json.loads(cuerpo)


class Peticion(BaseHTTPRequestHandler):
    def do_POST(self):
        cuerpo = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.recibidos.put((self.path, self.headers["X-Firma"], cuerpo))
        self.send_response(self.server.respuestas.pop(0) if self.server.respuestas else 204)
        self.end_headers()

    def log_message(self, *_):
        pass


class Avisar(unittest.TestCase):
    def setUp(self):
        self.app = App()
        self.addCleanup(self.app.server_close)
        self.addCleanup(self.app.shutdown)
        parche = mock.patch.object(avisos, "SEGUNDOS_REINTENTO", 0.05)
        parche.start()
        self.addCleanup(parche.stop)

    def test_llega_se_guarda_y_queda_al_dia(self):
        a = avisos.Avisador(self.app.url, CONEXION)
        self.assertTrue(a.llego(DATOS))
        ruta, firma, cuerpo, primero = self.app.aviso()
        self.assertEqual(ruta, "/api/aviso")
        momento = int(firma.split(",")[0].removeprefix("t="))
        self.assertAlmostEqual(momento, time.time(), delta=3)
        self.assertEqual(firma, avisos.firmar(avisos.clave_de(CONEXION), cuerpo, momento))
        self.assertEqual(primero["porGuardar"], [{
            "numero": "M1", "monto": 12500, "estado": "Aprobada", "fechaHora": "2026-12-23 15:35:53",
            "pagador": "Señora De Prueba", "banco": "Nequi", "referencia": None,
        }])

        a.guardado("M1")
        segundo = self.app.aviso()[3]
        self.assertEqual((segundo["guardados"], segundo["porGuardar"]), (primero["guardados"] + 1, []))
        self.assertGreater(segundo["turno"], primero["turno"])
        self.assertEqual(segundo["arranque"], primero["arranque"])

    def test_el_datafono_solo_cuenta_que_algo_se_guardo(self):
        a = avisos.Avisador(self.app.url, CONEXION)
        a.guardado()
        self.assertEqual(self.app.aviso()[3]["guardados"], 1)

    def test_un_pago_que_ya_estaba_solo_es_noticia_si_se_habia_avisado(self):
        a = avisos.Avisador(self.app.url, CONEXION)
        a.ya_estaba("M1")
        a.llego(DATOS)
        self.assertEqual(self.app.aviso()[3]["guardados"], 0)
        a.ya_estaba("M1")
        ultimo = self.app.aviso()[3]
        self.assertEqual((ultimo["guardados"], ultimo["porGuardar"]), (1, []))

    def test_late_cada_25_segundos_y_no_en_cada_mirada(self):
        a, reloj = avisos.Avisador(self.app.url, CONEXION), [100]
        with mock.patch.object(avisos.time, "monotonic", lambda: reloj[0]):
            for _ in range(26):  # 50 segundos, mirando cada 2
                a.sigo_aqui()
                reloj[0] += 2
        time.sleep(0.3)
        turnos = a._turno
        self.assertEqual(turnos, 2)
        a.guardado()
        self.assertEqual(a._turno, 3)

    def test_si_fallo_lo_intenta_otra_vez(self):
        self.app.respuestas = [503]
        a = avisos.Avisador(self.app.url, CONEXION)
        a.llego(DATOS)
        self.assertEqual(self.app.aviso()[2], self.app.aviso()[2])

    def test_con_la_app_caida_no_frena_ni_se_queja_en_cada_aviso(self):
        caida = App()
        url = caida.url
        caida.shutdown()
        caida.server_close()
        a = avisos.Avisador(url, CONEXION)
        with self.assertLogs(level="INFO") as log:
            inicio = time.perf_counter()
            for i in range(20):
                a.llego({**DATOS, "Número de transacción": f"M{i}"})
                a.guardado(f"M{i}")
            self.assertLess(time.perf_counter() - inicio, 0.2, "el lector no espera a la red")
            limite = time.time() + 8
            while a._recibe is None and time.time() < limite:
                time.sleep(0.02)
            a._url = self.app.url + "/api/aviso"  # la app volvio
            a.guardado()
            while not a._recibe and time.time() < limite:
                a.guardado()
                time.sleep(0.05)
        self.assertEqual([r.levelname for r in log.records], ["WARNING", "INFO"], log.output)

    def test_si_la_clave_no_coincide_el_log_dice_que_revisar(self):
        self.app.respuestas = [401] * 5
        a = avisos.Avisador(self.app.url, CONEXION)
        with self.assertLogs(level="WARNING") as log:
            a.llego(DATOS)
            self.app.aviso()
            time.sleep(0.2)
        self.assertIn("NEON_CONEXION_STR", log.output[0])
        self.assertNotIn("Prueba", log.output[0], "los datos del pago no van al log")

    def test_nunca_manda_mas_de_los_que_la_app_acepta(self):
        a = avisos.Avisador(self.app.url, CONEXION)
        for i in range(60):
            a.llego({**DATOS, "Número de transacción": f"M{i}"})
        limite, numeros = time.time() + 3, []
        while "M59" not in numeros and time.time() < limite:
            numeros = [p["numero"] for p in self.app.aviso()[3]["porGuardar"]]
        self.assertEqual((len(numeros), numeros[-1]), (50, "M59"))


class Piezas(unittest.TestCase):
    def test_firma_igual_que_la_app(self):
        """El mismo ejemplo de dashboard-web/test/lector.test.mjs."""
        self.assertEqual(
            avisos.firmar(avisos.clave_de(CONEXION), json.dumps({"hola": "señora"}, separators=(",", ":")).encode(), 1700000000),
            "t=1700000000,v1=3b8e70a36e24395a2ae725ca9abf740a9e64101943cb00b6f0656931c6f8ce11",
        )

    def test_la_clave_sale_solo_de_la_contrasena(self):
        clave = avisos.clave_de(CONEXION)
        self.assertEqual(avisos.clave_de("postgres://otro:clave-de-prueba@otra-pooler.example/x"), clave)
        self.assertNotEqual(avisos.clave_de("postgres://otro:otra@localhost/x"), clave)
        self.assertEqual(avisos.clave_de("postgres://u:a%40b@h/x"), avisos.clave_de("postgres://u:a%40b@h2/y"))
        for sin in ("postgres://u@h/x", "prueba", ""):
            self.assertIsNone(avisos.clave_de(sin))

    def test_acepta_la_direccion_como_se_copie(self):
        for escrita in ("https://app.example", "https://app.example/", " app.example ", "https://app.example/#/pagos?q=1"):
            self.assertEqual(avisos.direccion(escrita), "https://app.example/api/aviso")
        for nada in (None, "", "  "):
            self.assertIsNone(avisos.direccion(nada))

    def test_sin_configurar_no_hace_nada(self):
        for url, conexion in ((None, CONEXION), ("https://app.example", "prueba")):
            a = avisos.Avisador(url, conexion)
            self.assertFalse(a.activo)
            self.assertFalse(a.llego(DATOS))
            a.guardado("M1")
            a.ya_estaba("M1")
            a.sigo_aqui()
            self.assertIsNone(a._hilo)

    def test_un_pago_que_no_se_entiende_completo_no_se_avisa(self):
        for quitar in ("Monto", "Número de transacción", "Fecha", "Estado"):
            self.assertIsNone(avisos.pago_para_la_app({k: v for k, v in DATOS.items() if k != quitar}))
        for malo in ({"Monto": "mucho"}, {"Fecha": "ayer"}):
            self.assertIsNone(avisos.pago_para_la_app({**DATOS, **malo}))


if __name__ == "__main__":
    unittest.main()
