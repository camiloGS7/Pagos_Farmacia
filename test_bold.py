"""
Pruebas del lector de correos de Bold (bold.py). No tocan Gmail ni Neon.

    python -m unittest test_bold.py

Los HTML de pruebas_bold/ son correos reales de Bold con los datos del negocio
y de la tarjeta cambiados por valores de prueba.
"""

import unittest
from datetime import date, datetime
from email.message import EmailMessage
from pathlib import Path

import bold

CARPETA = Path(__file__).with_name("pruebas_bold")


def correo(html, asunto="", fecha="Tue, 15 Dec 2026 02:56:46 +0000"):
    m = EmailMessage()
    m["From"] = "Bold <no-responder@bold.co>"
    m["Subject"] = asunto
    m["Date"] = fecha
    m.set_content("texto")
    m.add_alternative(html, subtype="html")
    return m


class Comprobante(unittest.TestCase):
    def test_comprobante_real(self):
        html = (CARPETA / "comprobante.html").read_text(encoding="utf-8")
        d = bold.leer_comprobante(html)
        self.assertEqual(d["id_bold"], "CPPRUEBA0001")
        self.assertEqual(d["monto"], 5250)
        self.assertEqual(d["propina"], 0)
        self.assertEqual(d["estado"], "Aprobada")
        self.assertEqual(d["fecha_hora"], datetime(2026, 12, 14, 18, 9, 42))
        self.assertEqual(d["terminal"], "TERM0001")
        self.assertEqual(d["autorizacion"], "123456")
        self.assertEqual(d["ultimos4"], "1234")
        self.assertEqual(d["descripcion"], "Mastercard débito")
        self.assertEqual(d["captura"], "Sin contacto")
        self.assertEqual(d["cuotas"], 1)

    def test_sin_asunto_se_reconoce_por_el_contenido(self):
        html = (CARPETA / "comprobante.html").read_text(encoding="utf-8")
        tipo, d = bold.leer_correo(correo(html, asunto=""), "")
        self.assertEqual(tipo, "venta")
        self.assertEqual(d["monto"], 5250)

    def test_plantilla_vieja(self):
        # Como venian en 2025: "ID Transacción Bold", "APP Label", "Cuenta",
        # el numero de tarjeta enmascarado largo y "Pago sin contacto" suelto.
        html = """<html><body><table>
          <tr><td>Comprobante de pago Bold</td></tr><tr><td>Transacción aprobada</td></tr>
          <tr><td>$77.500</td></tr><tr><td>2025/08/03 12:59:42</td></tr>
          <tr><td>Terminal</td><td>MN0QZ465</td></tr>
          <tr><td>Código de autorización</td><td>R02343</td></tr>
          <tr><td>ID Transacción Bold</td><td>CPVIEJA00001</td></tr>
          <tr><td>Método de pago</td><td>548494******8039</td></tr>
          <tr><td>Cuotas</td><td>1</td></tr>
          <tr><td>APP Label</td><td>Mastercard</td></tr>
          <tr><td>Cuenta</td><td>Crédito</td></tr>
          <tr><td>Pago sin contacto</td></tr>
          <tr><td>Subtotal</td><td>$77.500</td></tr><tr><td>Propina</td><td>$0</td></tr>
          <tr><td>Total</td><td>$77.500</td></tr>
        </table></body></html>"""
        d = bold.leer_comprobante(html)
        self.assertEqual(d["id_bold"], "CPVIEJA00001")
        self.assertEqual(d["monto"], 77500)
        self.assertEqual(d["ultimos4"], "8039")
        self.assertEqual(d["descripcion"], "Mastercard crédito")
        self.assertEqual(d["captura"], "Sin contacto")

    def test_cobro_con_qr_de_bold(self):
        # Plantilla de los pagos con el QR de Bold: sin "Comprobante de pago"
        # ni "Transacción aprobada", con etiquetas terminadas en dos puntos.
        html = """<div><p>$ 20.500</p><p>2026/07/16 18:29:54</p><p>Glosar</p>
          <p>Referencia de pago:</p><p>REFPRUEBA1</p>
          <p>ID Transacción Bold:</p><p>TPRUEBA0001</p>
          <p>Método de cobro:</p><p>QR Online</p>
          <p>Subtotal:</p><p>$ 20.500</p><p>Propina:</p><p>$ 0</p>
          <p>Total:</p><p>$ 20.500</p></div>"""
        tipo, d = bold.leer_correo(correo(html), "Compra por $20.500 en Glosar")
        self.assertEqual(tipo, "venta")
        self.assertEqual(d["id_bold"], "TPRUEBA0001")
        self.assertEqual(d["monto"], 20500)
        self.assertEqual(d["estado"], "Aprobada")
        self.assertEqual(d["fecha_hora"], datetime(2026, 7, 16, 18, 29, 54))
        self.assertEqual(d["descripcion"], "QR Bold")
        self.assertEqual(d["autorizacion"], "REFPRUEBA1")
        self.assertIsNone(d["ultimos4"])

    def test_plantilla_vp_receipt(self):
        # "App" y "label" en dos lineas, "Medio de pago" con la tarjeta y
        # "Metodo de cobro: Datáfono".
        html = """<div><p>VP Receipt</p><p>Transacción aprobada</p><p>COP</p><p>$ 32.000</p>
          <p>2026/09/08 17:10:53</p><p>Terminal</p><p>TERM0001</p>
          <p>ID Transacción Bold</p><p>CPPRUEBA0002</p><p>Código de autorización</p><p>601058</p>
          <p>App</p><p>label</p><p>Debit Mastercard</p><p>Metodo de cobro</p><p>Datáfono</p>
          <p>Medio de pago</p><p>***3178</p><p>Cuenta</p><p>Ahorros</p>
          <p>Total</p><p>$ 32.000</p></div>"""
        d = bold.leer_comprobante(html)
        self.assertEqual(d["descripcion"], "Mastercard débito")
        self.assertEqual(d["ultimos4"], "3178")
        self.assertEqual(d["monto"], 32000)

    def test_qr_bre_b_por_bold(self):
        html = """<div><p>Bre-B QR Receipt</p><p>Transacción aprobada</p><p>$70.000 COP</p>
          <p>2026/11/18 11:39:55</p><p>ID Transacción Bold</p><p>TPRUEBA0003</p>
          <p>Código de autorización</p><p>119144021301293</p><p>Método de pago</p><p>QR Bre-B</p>
          <p>Total</p><p>$70.000</p></div>"""
        d = bold.leer_comprobante(html)
        self.assertEqual(d["descripcion"], "QR Bre-B (Bold)")
        self.assertEqual(d["estado"], "Aprobada")
        self.assertIsNone(d["ultimos4"])
        self.assertEqual(d["monto"], 70000)

    def test_comprobante_incompleto_da_la_cara(self):
        html = "<p>Comprobante de pago Bold</p><p>Transacción aprobada</p><p>Total</p><p>$ 1.000</p>"
        with self.assertRaises(bold.PlantillaDesconocida):
            bold.leer_comprobante(html)

    def test_compra_por_sin_comprobante_da_la_cara(self):
        with self.assertRaises(bold.PlantillaDesconocida):
            bold.leer_correo(correo("<p>Hola</p>"), "Compra por $6.000 en Glosar")


class Cierre(unittest.TestCase):
    def test_cierre_real(self):
        html = (CARPETA / "cierre.html").read_text(encoding="utf-8")
        tipo, d = bold.leer_correo(correo(html), "¡Tienes un nuevo cierre de ventas!")
        self.assertEqual(tipo, "cierre")
        self.assertEqual(d["fecha"], date(2026, 12, 14))
        self.assertEqual(d["desde"], datetime(2026, 12, 14, 18, 9))
        self.assertEqual(d["hasta"], datetime(2026, 12, 14, 21, 56))
        self.assertEqual(d["valor"], 5250)
        self.assertEqual(d["ventas_total"], 5250)
        self.assertEqual(d["ventas_cantidad"], 1)
        self.assertEqual(d["anulaciones_total"], 0)

    def test_cierre_de_diciembre_que_llega_en_enero(self):
        html = """<p>Tu cierre de ventas</p><p>Valor de tu cierre:</p><p>$10.000</p>
          <p>Ventas exitosas:</p><p>$10.000</p><p>2</p><p>transacciones</p>
          <p>Anulaciones:</p><p>$0</p><p>0</p><p>transacciones</p>
          <p>Desde</p><p>31 de diciembre - 01:00 pm</p><p>Hasta</p><p>1 de enero - 12:05 am</p>"""
        d = bold.leer_cierre(html, bold.fecha_del_correo(correo(html, fecha="Thu, 1 Jan 2027 06:00:00 +0000")))
        self.assertEqual(d["desde"], datetime(2026, 12, 31, 13, 0))
        self.assertEqual(d["hasta"], datetime(2027, 1, 1, 0, 5))

    def test_hora_12_del_mediodia_y_medianoche(self):
        self.assertEqual(bold._momento("desde 5 de mayo - 12:30 pm", "desde", None).hour, 12)
        self.assertEqual(bold._momento("desde 5 de mayo - 12:30 am", "desde", None).hour, 0)


class Otros(unittest.TestCase):
    def test_publicidad_se_ignora(self):
        tipo, d = bold.leer_correo(correo("<p>Tu dinero está en trámite bancario</p>"), "Tu dinero está en trámite bancario")
        self.assertEqual((tipo, d), ("otro", None))

    def test_describir_tarjeta(self):
        self.assertEqual(bold.describir_tarjeta("Debit Mastercard", "Ahorros"), "Mastercard débito")
        self.assertEqual(bold.describir_tarjeta("VISA CREDITO", "Crédito"), "Visa crédito")
        self.assertEqual(bold.describir_tarjeta("Visa Debit", None), "Visa débito")
        self.assertEqual(bold.describir_tarjeta(None, None), "Tarjeta")

    def test_es_de_bold(self):
        self.assertTrue(bold.es_de_bold(correo("<p>x</p>")))
        m = EmailMessage()
        m["From"] = "Nequi <notificaciones@nequi.com.co>"
        self.assertFalse(bold.es_de_bold(m))


if __name__ == "__main__":
    unittest.main()
