# -*- coding: utf-8 -*-
"""Importación confirmada de archivos al seguimiento persistente.

Se vuelve a procesar el archivo original en el servidor: el cliente no envía
probabilidades ni decide qué filas insertar. La vista previa previa NO guarda.
Solo administración puede confirmar una importación.
"""
from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path

import pandas as pd
from fastapi import Depends, FastAPI, HTTPException, UploadFile

from api import autenticacion as auth
from api import lotes
from api import seguimiento as seg
from src import cargue_flexible, procesamiento_lotes

MAX_IMPORTACION = 2000
IDENTIFICACION = {
    "nombre": {"nombre", "nombre_paciente", "paciente", "patient_name", "name"},
    "documento": {"documento", "identificacion", "cedula", "numero_documento",
                   "documento_identidad", "document_id"},
    "telefono": {"telefono", "celular", "movil", "phone", "phone_number"},
    "fecha_alta": {"fecha_alta", "fecha_egreso", "discharge_date", "fecha_salida"},
}


def columnas_identidad(tabla: pd.DataFrame) -> dict[str, str]:
    """Identifica campos administrativos, sin tratarlos como predictores."""
    normalizadas = {}
    for columna in tabla.columns:
        normalizadas.setdefault(cargue_flexible.normalizar(columna), columna)
        normalizadas.setdefault(cargue_flexible.clave(columna), columna)
    return {campo: next((normalizadas[n] for n in opciones if n in normalizadas), "")
            for campo, opciones in IDENTIFICACION.items()}


def texto(valor: object) -> str:
    if pd.isna(valor):
        return ""
    return str(valor).strip()


def fecha_valida(valor: object) -> str:
    if pd.isna(valor):
        return ""
    if isinstance(valor, (pd.Timestamp, datetime, date)):
        return valor.date().isoformat() if isinstance(valor, (pd.Timestamp, datetime)) else valor.isoformat()
    cadena = str(valor).strip()
    try:
        return date.fromisoformat(cadena[:10]).isoformat()
    except ValueError:
        return ""


def identidad(registro: pd.Series, columnas: dict[str, str]) -> dict[str, str]:
    return {
        "nombre": texto(registro[columnas["nombre"]]) if columnas["nombre"] else "",
        "documento": texto(registro[columnas["documento"]]) if columnas["documento"] else "",
        "telefono": texto(registro[columnas["telefono"]]) if columnas["telefono"] else "",
        "fecha_alta": fecha_valida(registro[columnas["fecha_alta"]]) if columnas["fecha_alta"] else "",
    }


def caracteristicas(fila: pd.Series) -> dict:
    """Serializa las variables efectivamente utilizadas por la predicción."""
    valores = {}
    for columna, valor in fila.items():
        if pd.isna(valor):
            valores[columna] = None
        elif hasattr(valor, "item"):
            valores[columna] = valor.item()
        else:
            valores[columna] = valor
    # Campos descriptivos para el historial; no se reevalúa aquí el modelo.
    valores["edad"] = valores.get("edad_num") or 0
    valores["genero"] = valores.get("gender", "")
    valores["ingresos"] = valores.get("number_inpatient") or 0
    valores["egreso"] = str(valores.get("discharge_disposition_id") or "")
    return valores


async def importar(archivo: UploadFile, sesion=Depends(auth.exige("Cargar archivo"))):
    """Vuelve a analizar y confirma una inserción atómica en SQLite.

    Requiere nombre, documento y fecha de alta reales en cada fila.
    La combinación documento + alta identifica una hospitalización para
    impedir que una nueva carga duplique los mismos registros.
    """
    # Usa exactamente las validaciones, exclusiones y el modelo del cargador.
    resultado = await lotes.analizar(archivo, _=sesion)
    if resultado["analizadas"] > MAX_IMPORTACION:
        raise HTTPException(
            422, f"Para registrar pacientes, divida el archivo en lotes de máximo {MAX_IMPORTACION} hospitalizaciones."
        )
    await archivo.seek(0)
    crudo = lotes.leer_tabla(await archivo.read(), archivo.filename or "")
    columnas = columnas_identidad(crudo)
    requeridas = [x for x in ("nombre", "documento", "fecha_alta") if not columnas[x]]
    if requeridas:
        raise HTTPException(
            422, "Para guardar pacientes, el archivo necesita columnas: "
            + ", ".join(requeridas) + ". La estimación temporal no requiere identificadores."
        )

    numericas, categoricas, por_defecto = lotes.datos.cargar_columnas()
    X, _ = cargue_flexible.preparar_tolerante(crudo, numericas, categoricas, por_defecto)
    if "discharge_disposition_id" in crudo.columns:
        codigos = pd.to_numeric(crudo["discharge_disposition_id"], errors="coerce")
        X = X.loc[~codigos.isin(procesamiento_lotes.EXCLUIR_EGRESOS).reindex(X.index, fill_value=False)]
    probabilidades = {int(f["fila_csv"]) - 2: f for f in resultado["lista"]}

    preparados = []
    incompletos = 0
    for indice, fila in X.iterrows():
        info = identidad(crudo.loc[indice], columnas)
        if not info["nombre"] or not info["documento"] or not info["fecha_alta"]:
            incompletos += 1
            continue
        pred = probabilidades[int(indice)]
        preparados.append((info, caracteristicas(fila), pred))
    creados, duplicados = 0, 0
    alertas_creadas = 0
    lote_actual = set()
    with seg.conexion() as cx:
        for info, entradas, pred in preparados:
            clave = (info["documento"], info["fecha_alta"])
            existe = cx.execute(
                "SELECT 1 FROM seguimiento WHERE documento = ? AND fecha_alta = ? LIMIT 1", clave
            ).fetchone()
            if clave in lote_actual or existe:
                duplicados += 1
                continue
            lote_actual.add(clave)
            cx.execute(
                """INSERT INTO seguimiento
                   (creado, registrado_por, nombre, documento, telefono, fecha_alta,
                    entradas, probabilidad, umbral, alerta, estado)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente')""",
                (
                    datetime.now().isoformat(timespec="seconds"),
                    sesion.get("usuario", ""),
                    info["nombre"][:120], info["documento"][:40],
                    info["telefono"][:40], info["fecha_alta"],
                    json.dumps(entradas, ensure_ascii=False),
                    float(pred["probabilidad"]), float(resultado["umbral"]),
                    int(pred["alerta"]),
                ),
            )
            creados += 1
            alertas_creadas += int(pred["alerta"])

    return {
        "registrados": creados,
        "duplicados": duplicados,
        "sin_identificacion": incompletos,
        "descartados_clinicos": resultado["descartados"],
        "analizados": resultado["analizadas"],
        "alertas_registradas": alertas_creadas,
        "sin_alerta_registrados": creados - alertas_creadas,
    }


def registrar(app: FastAPI) -> None:
    app.post("/api/archivo/registrar")(importar)
