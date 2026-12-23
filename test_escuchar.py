"""Pruebas del vigilante (escuchar_pagos.py) con un Gmail de mentira.

    python -m unittest test_escuchar.py
"""

import os
import unittest
from unittest import mock

for variable in ("GMAIL_ACCOUNT", "GMAIL_APP_PASSWORD", "NEON_CONEXION_STR"):
    os.environ.setdefault(variable, "prueba")

import escuchar_pagos as ep  # noqa: E402

CABECERA = b"BODY[HEADER.FIELDS (FROM)]"


class Basta(Exception):
    """Corta el bucle infinito al acabarse el guion."""


class GmailFalso:
    """Bandeja que crece segun un guion: {numero de mirada: [(uid, de)]}."""

    def __init__(self, guion, atrasado=False):
        self.guion, self.atrasado = guion, atrasado
        self.correos, self.miradas, self.busquedas = {}, 0, 0

    def select_folder(self, _nombre):
        for uid, de in self.guion.get(self.miradas, []):
            self.correos[uid] = de
        self.miradas += 1
        return {b"UIDNEXT": max(self.correos, default=99) + 1}

    def search(self, _criterio):
        self.busquedas += 1
        return [] if self.atrasado else sorted(self.correos)

    def fetch(self, rango, _campos):
        a, b = map(int, rango.split(":"))
        return {u: {b"SEQ": 1, CABECERA: b"From: X <" + d.encode() + b">"} for u, d in self.correos.items() if a <= u <= b}


class Vigilar(unittest.TestCase):
    def correr(self, gmail, miradas, segundos_por_mirada=2):
        """Corre el bucle ese numero de miradas; devuelve [(motivo, uids)]."""
        tandas, reloj = [], [0]

        def dormir(_s):
            if gmail.miradas > miradas:
                raise Basta
            reloj[0] += segundos_por_mirada

        def tanda(_cliente, uids, motivo, resueltos):
            nuevos = [u for u in uids if u not in resueltos]
            if nuevos:
                tandas.append((motivo, nuevos))
                resueltos.update(nuevos)

        with mock.patch.object(ep, "procesar_tanda", tanda), \
                mock.patch.object(ep.time, "sleep", dormir), \
                mock.patch.object(ep.time, "monotonic", lambda: reloj[0]), \
                self.assertRaises(Basta):
            ep.vigilar(gmail)
        return tandas

    def test_ve_el_pago_en_la_siguiente_mirada(self):
        gmail = GmailFalso({0: [(100, ep.REMITENTE_NEQUI)], 3: [(101, ep.REMITENTE_NEQUI), (102, "otro@example.com")],
                            4: [(103, ep.REMITENTE_BOLD.upper())]})
        self.assertEqual(self.correr(gmail, 8), [("al conectar", [100]), ("correo nuevo", [101]), ("correo nuevo", [103])])

    def test_no_depende_del_buscador_de_gmail(self):
        gmail = GmailFalso({2: [(100, ep.REMITENTE_NEQUI)]}, atrasado=True)
        self.assertEqual(self.correr(gmail, 5), [("correo nuevo", [100])])

    def test_repasa_la_ventana_cada_dos_minutos(self):
        gmail = GmailFalso({})
        self.correr(gmail, 5, segundos_por_mirada=ep.SEGUNDOS_REPASO)
        self.assertGreaterEqual(gmail.busquedas, 4)

    def test_sin_correos_pendientes_no_abre_la_base(self):
        with mock.patch.object(ep, "base_de_datos", side_effect=AssertionError("abrio la base")):
            ep.procesar_tanda(None, [1, 2], "repaso", {1, 2})

    def test_si_gmail_pide_calma_se_espera_mas(self):
        self.assertTrue(ep.pide_calma(Exception("[OVERQUOTA] Account exceeded command or bandwidth limits")))
        self.assertFalse(ep.pide_calma(ConnectionError("socket cerrado")))


if __name__ == "__main__":
    unittest.main()
