"""Permisos asistenciales, histórico de llamadas y organización web."""
from __future__ import annotations

import asyncio
import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd
from fastapi import HTTPException, UploadFile

from api import autenticacion, importacion, seguimiento

RAIZ = Path(__file__).resolve().parents[1]


class PermisosAsistencialesTest(unittest.TestCase):
    def test_personal_asistencial_no_ve_laboratorio(self):
        p = autenticacion.PERMISOS["clinico"]
        for nombre in ("Guía", "Estimar riesgo", "Seguimiento", "Asistente"):
            self.assertIn(nombre, p)
        for nombre in ("Cargar archivo", "Fijar umbral", "Comparar modelos",
                       "Recorrido grabado", "Desempeño", "Mapa de calor", "Reportes"):
            self.assertNotIn(nombre, p)

    def test_coordinacion_conserva_laboratorio_y_operacion(self):
        p = autenticacion.PERMISOS["coordinador"]
        for nombre in ("Seguimiento", "Cargar archivo", "Fijar umbral",
                       "Reportes", "Comparar modelos", "Recorrido grabado"):
            self.assertIn(nombre, p)

    def test_menu_cuatro_opciones_asistenciales(self):
        rutas = (RAIZ / "web/src/rutas.tsx").read_text(encoding="utf-8")
        self.assertIn("ruta: 'panel'", rutas)
        self.assertIn("ruta: 'seguimiento'", rutas)
        self.assertIn("ruta: 'estimar'", rutas)
        self.assertIn("ruta: 'agenda'", rutas)
        self.assertIn("ocultarEnMenu: true", rutas)
        app = (RAIZ / "web/src/App.tsx").read_text(encoding="utf-8")
        self.assertIn("PermisoRuta", app)
        self.assertIn("sesion.permisos.includes(permiso)", app)


class HistorialContactosTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        carpeta = Path(self.tmp.name)
        parch_carpeta = patch.object(seguimiento, "CARPETA", carpeta)
        parch_archivo = patch.object(seguimiento, "ARCHIVO", carpeta / "seguimiento.db")
        parch_carpeta.start()
        parch_archivo.start()
        self.addCleanup(parch_carpeta.stop)
        self.addCleanup(parch_archivo.stop)
        seguimiento.preparar()
        with seguimiento.conexion() as db:
            db.execute(
                """INSERT INTO seguimiento
                   (creado, registrado_por, nombre, entradas,
                    probabilidad, umbral, alerta)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                ("2026-11-24", "demo", "Paciente de prueba", json.dumps({}),
                 .4, .2, 1),
            )
            self.identificador = int(db.execute(
                "SELECT id FROM seguimiento LIMIT 1"
            ).fetchone()["id"])

    def test_contactos_no_sobrescriben_anteriores(self):
        usuario = {"usuario": "coordinador"}
        seguimiento.registrar_contacto(
            self.identificador,
            seguimiento.NuevoContacto(
                resultado="sin_respuesta", observaciones="No contestó"
            ),
            sesion=usuario,
        )
        seguimiento.registrar_contacto(
            self.identificador,
            seguimiento.NuevoContacto(
                resultado="contactado", observaciones="Llamada completada"
            ),
            sesion=usuario,
        )
        r = seguimiento.contactos(self.identificador, _=usuario)
        self.assertEqual(len(r["contactos"]), 2)
        self.assertEqual(r["contactos"][0]["observaciones"], "Llamada completada")
        self.assertEqual(r["contactos"][1]["observaciones"], "No contestó")
        with seguimiento.conexion() as db:
            estado = db.execute(
                "SELECT estado FROM seguimiento WHERE id = ?", (self.identificador,)
            ).fetchone()["estado"]
        self.assertEqual(estado, "contactado")

    def test_busqueda_agenda_supera_limite_y_filtra_semana(self):
        with seguimiento.conexion() as db:
            db.executemany(
                """INSERT INTO seguimiento
                   (creado, registrado_por, nombre, documento, entradas,
                    probabilidad, umbral, alerta, estado, fecha_agendada)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                [("2026-11-24", "demo", f"Prioritario {i}", f"P{i}", "{}",
                  .9, .2, 1, "pendiente", "") for i in range(35)] +
                [("2026-11-24", "demo", "Buscado pendiente", "DEMO123", "{}",
                  .01, .2, 0, "pendiente", ""),
                 ("2026-11-24", "demo", "Buscado agendado", "DEMO456", "{}",
                  .2, .2, 1, "agendado", "2026-11-24"),
                 ("2026-11-24", "demo", "Buscado otra semana", "DEMO789", "{}",
                  .2, .2, 1, "agendado", "2026-12-01")],
            )
        normal = seguimiento.agenda("2026-11-23", _={})
        self.assertEqual(len(normal["sin_agendar"]), 30)
        encontrado = seguimiento.agenda("2026-11-23", q="DEMO123", _={})
        self.assertEqual([p["nombre"] for p in encontrado["sin_agendar"]], ["Buscado pendiente"])
        encontrado = seguimiento.agenda("2026-11-23", q="Buscado", _={})
        self.assertEqual(len(encontrado["sin_agendar"]), 1)
        self.assertEqual([p["nombre"] for d in encontrado["dias"] for p in d["pacientes"]],
                         ["Buscado agendado"])

    def test_reprogramar_exige_fecha(self):
        with self.assertRaises(HTTPException) as ex:
            seguimiento.registrar_contacto(
                self.identificador,
                seguimiento.NuevoContacto(resultado="reprogramar"),
                sesion={"usuario": "coordinador"},
            )
        self.assertEqual(ex.exception.status_code, 422)

    def test_contactos_de_pacientes_son_independientes(self):
        with seguimiento.conexion() as db:
            db.execute(
                """INSERT INTO seguimiento
                   (creado, registrado_por, nombre, entradas,
                    probabilidad, umbral, alerta)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                ("2026-11-24", "demo", "Otro paciente", "{}", .1, .2, 0),
            )
            segundo = int(db.execute(
                "SELECT MAX(id) AS id FROM seguimiento"
            ).fetchone()["id"])
        seguimiento.registrar_contacto(
            self.identificador, seguimiento.NuevoContacto(resultado="contactado"),
            sesion={"usuario": "coordinador"},
        )
        self.assertEqual(len(seguimiento.contactos(segundo, _={})["contactos"]), 0)



class ImportacionPersistenteTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        carpeta = Path(self.tmp.name)
        for campo, valor in (("CARPETA", carpeta), ("ARCHIVO", carpeta / "seguimiento.db")):
            parche = patch.object(seguimiento, campo, valor)
            parche.start()
            self.addCleanup(parche.stop)
        seguimiento.preparar()

    def test_reconoce_identificadores_en_espanol(self):
        marco = pd.DataFrame([{
            "Nombre del paciente": "Paciente de prueba",
            "Cédula": "DEMO01",
            "Fecha de alta": "2026-11-24",
        }])
        columnas = importacion.columnas_identidad(marco)
        self.assertEqual(columnas["nombre"], "Nombre del paciente")
        self.assertEqual(columnas["documento"], "Cédula")
        self.assertEqual(columnas["fecha_alta"], "Fecha de alta")
        self.assertEqual(importacion.identidad(marco.iloc[0], columnas)["fecha_alta"], "2026-11-24")

    def test_confirmacion_omite_duplicados_y_incompletos(self):
        marco = pd.DataFrame([
            {"nombre": "Caso uno", "documento": "DEMO01", "fecha_alta": "2026-11-24"},
            {"nombre": "Caso dos", "documento": "DEMO02", "fecha_alta": "2026-11-25"},
            {"nombre": "", "documento": "DEMO03", "fecha_alta": "2026-11-25"},
        ])
        X = pd.DataFrame([
            {"edad_num": 50, "gender": "Female", "number_inpatient": 0},
            {"edad_num": 65, "gender": "Male", "number_inpatient": 1},
            {"edad_num": 35, "gender": "Female", "number_inpatient": 0},
        ])

        async def analisis(f, _=None):
            await f.read()
            return {
                "analizadas": 3, "descartados": 0, "umbral": .15,
                "lista": [
                    {"fila_csv": 2, "probabilidad": .1, "alerta": False},
                    {"fila_csv": 3, "probabilidad": .3, "alerta": True},
                    {"fila_csv": 4, "probabilidad": .2, "alerta": True},
                ],
            }

        def archivo():
            return UploadFile(
                filename="casos.csv",
                file=io.BytesIO(marco.to_csv(index=False).encode("utf-8")),
            )

        with patch("api.importacion.lotes.analizar", new=analisis), \
             patch("api.importacion.lotes.datos.cargar_columnas", return_value=([], [], {})), \
             patch("api.importacion.cargue_flexible.preparar_tolerante", return_value=(X, {})):
            primera = asyncio.run(importacion.importar(archivo(), sesion={"usuario": "coordinador"}))
            segunda = asyncio.run(importacion.importar(archivo(), sesion={"usuario": "coordinador"}))

        self.assertEqual(primera["registrados"], 2)
        self.assertEqual(primera["alertas_registradas"], 1)
        self.assertEqual(primera["sin_identificacion"], 1)
        self.assertEqual(segunda["registrados"], 0)
        self.assertEqual(segunda["duplicados"], 2)
        with seguimiento.conexion() as cx:
            total = cx.execute("SELECT COUNT(*) FROM seguimiento").fetchone()[0]
        self.assertEqual(total, 2)

if __name__ == "__main__":
    unittest.main()
