# Laboratorio de IA — aplicación web React + FastAPI

## Objetivo y navegación

El administrador realiza experimentos reales de clasificación de reingreso antes de 30 días en **Laboratorio de IA**. **Todo lo que hay detrás** contiene resultados históricos y explicaciones del proyecto. La aplicación Streamlit anterior se conserva en app/ y tiene su propio flujo experimental.

## Flujo de trabajo

| Etapa | Evidencia en la interfaz web |
|---|---|
| Contexto y recolección | Problema y procedencia UCI documentados fuera del experimento |
| Carga y análisis | CSV original, número de filas y columnas, faltantes, distribución, media, mediana, desviación, cuartiles y tasas descriptivas por categoría |
| Selección | Lista editable de columnas presentes y admitidas por el esquema del proyecto |
| Limpieza | Vista previa y auditoría del servidor: duplicados tras normalizar ausentes, pacientes sin ID, egresos excluidos y desenlaces inválidos; posiciones de registros y descarga por motivo |
| Partición | Tres deslizadores, 70/15/15 por defecto, mínimo 5% cada uno y total 100%; agrupación por paciente |
| Transformación y entrenamiento | HistGradientBoostingClassifier y MLPClassifier, pipelines ajustados solo en entrenamiento |
| Búsqueda | 1–3 configuraciones por algoritmo, seleccionadas por AP en validación |
| Evaluación | AP, ROC-AUC, precisión, recall, F1, matriz de confusión y brecha de AP; selección por validación, no por prueba |
| Exportación | Pipeline ganador, predictores y umbral en archivo joblib experimental; no se publica automáticamente |

## Datos y controles

- CSV separado por comas, hasta 20 MiB y 120.000 registros, con patient_nbr y readmitted (NO, >30, <30) o y (0, 1).
- El archivo original se conserva. La vista previa de limpieza y el entrenamiento comparten la misma función de depuración. Las posiciones son números de registro, sin contar el encabezado; no necesariamente números de línea física de un CSV con campos multilínea.
- Los predictores se limitan al esquema de app/valores_por_defecto.json presentes en el archivo. Las variables derivadas que no estén presentes no se generan automáticamente en este flujo web. Identificadores y etiquetas no son predictores.
- Los faltantes se reportan antes de entrenar; GB admite faltantes numéricos y usa codificación ordinal para categorías. MLP imputa medianas, escala y aplica one-hot con un límite de categorías. Los transformadores se ajustan únicamente en entrenamiento.
- Las tasas por categoría calculadas sobre todo el CSV son exploratorias, no causales. No deben utilizarse para ajustar características después de consultar la prueba. La selección manual previa a la partición y la revisión de todo el CSV son limitaciones metodológicas del laboratorio.
- GroupShuffleSplit asigna pacientes completos; las proporciones reales de hospitalizaciones pueden variar. Se requieren al menos 120 registros, 30 pacientes y ambas clases en las tres particiones.
- La búsqueda no es exhaustiva. El ganador y su umbral se eligen en validación; la prueba se utiliza para informar resultados, no elegir ganador.
- No se sustituye models/gradient_boosting_ajustado.joblib. El prototipo es académico y no está validado clínicamente. Solo abra archivos joblib de origen confiable.

## Ejecución y comprobación

Consulte [ejecución local](ejecucion_local_reingresaia.md). La API exige el permiso Entrenar en vivo para POST /api/experimento/preparar y POST /api/experimento; el segundo transmite eventos NDJSON. Reinicie API y frontend después de actualizar el repositorio. Use datos públicos o anonimizados.

Las métricas del experimento dependen del archivo, las columnas y las particiones. No se deben presentar como resultados históricos ni como validación externa. La interfaz muestra los resultados tabulares y permite descargar el pipeline; las curvas de pérdida y predicciones individuales disponibles en el motor o Streamlit no se presentan actualmente en la interfaz web.
