import { Download } from 'lucide-react'
import { useState } from 'react'
import { numero } from '../lib/formato'
import './evaluacion-experimento.css'

const METRICAS_PRINCIPALES = [
  ['AP_validacion', 'AP en validación'],
  ['AP_prueba', 'AP en prueba'],
  ['ROC_AUC_prueba', 'ROC-AUC en prueba'],
  ['recall_prueba', 'Sensibilidad en prueba'],
  ['precision_prueba', 'Precisión en prueba'],
  ['F1_prueba', 'F1 en prueba'],
] as const

const METRICAS_ADICIONALES = [
  ['AP_entrenamiento', 'AP en entrenamiento'],
  ['ROC_AUC_validacion', 'ROC-AUC en validación'],
  ['brecha_AP', 'Brecha de AP entre entrenamiento y validación'],
  ['umbral', 'Umbral de clasificación'],
] as const

const MATRIZ = [
  ['VP', 'Verdaderos positivos'],
  ['FN', 'Falsos negativos'],
  ['FP', 'Falsos positivos'],
  ['VN', 'Verdaderos negativos'],
] as const

type Metrica = (typeof METRICAS_PRINCIPALES | typeof METRICAS_ADICIONALES | typeof MATRIZ)[number]
type Comparacion = { modelo: string } & Partial<Record<Metrica[0], number | null>>

export interface ResultadoExperimento {
  elegido: string
  justificacion: string
  comparacion: Comparacion[]
  particiones: { conjunto: string; registros: number; pacientes: number; prevalencia: number }[]
  busqueda: {
    modelo: string
    configuracion: number
    parametros: string
    AP_entrenamiento: number
    AP_validacion: number
    ROC_AUC_validacion: number
    brecha_AP: number
  }[]
}

const VISTAS = [
  ['comparacion', 'Comparación de modelos'],
  ['particiones', 'Particiones reales'],
  ['busqueda', 'Búsqueda de hiperparámetros'],
] as const

const NOMBRES_CONJUNTOS: Record<string, string> = {
  entrenamiento: 'Entrenamiento',
  validacion: 'Validación',
  prueba: 'Prueba',
}

function TablaComparacion({ filas, elegido, metricas, decimales = 4 }: {
  filas: Comparacion[]
  elegido: string
  metricas: readonly Metrica[]
  decimales?: number
}) {
  return (
    <table className="evaluacion-tabla">
      <thead><tr><th scope="col">Métrica</th>
        {filas.map(({ modelo }) => (
          <th scope="col" key={modelo} className={modelo === elegido ? 'evaluacion-elegido' : undefined}>
            {modelo}
          </th>
        ))}
      </tr></thead>
      <tbody>{metricas.map(([clave, titulo]) => (
        <tr key={clave}>
          <th scope="row">{titulo}</th>
          {filas.map(fila => {
            const valor = fila[clave]
            return <td key={fila.modelo}>{valor == null ? '—' : numero(valor, decimales)}</td>
          })}
        </tr>
      ))}</tbody>
    </table>
  )
}

function descargarModelo(contenido: string) {
  const bytes = Uint8Array.from(atob(contenido), caracter => caracter.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = 'reingresaia-experimental.joblib'
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function EvaluacionExperimento({ resultado, exportacion, preparandoExportacion }: {
  resultado: ResultadoExperimento
  exportacion: string
  preparandoExportacion: boolean
}) {
  const [vista, setVista] = useState<(typeof VISTAS)[number][0]>('comparacion')

  return (
    <div className="evaluacion-experimento">
      <div className="evaluacion-resumen">
        <section className="evaluacion-panel evaluacion-modelo" aria-labelledby="evaluacion-modelo-titulo">
          <p className="evaluacion-etiqueta">Modelo seleccionado por AP en validación</p>
          <h3 id="evaluacion-modelo-titulo">{resultado.elegido}</h3>
          <p>{resultado.justificacion}</p>
        </section>
        <section className="evaluacion-panel evaluacion-exportacion" aria-labelledby="evaluacion-exportacion-titulo">
          <h3 id="evaluacion-exportacion-titulo">Exportación experimental</h3>
          <p>El archivo .joblib incluye el modelo seleccionado y su preprocesamiento.</p>
          {exportacion ? (
            <button type="button" className="pastilla pastilla-rellena" onClick={() => descargarModelo(exportacion)}>
              <Download size={16} aria-hidden="true" /> Descargar modelo
            </button>
          ) : (
            <p role="status">{preparandoExportacion ? 'Preparando el archivo…' : 'Archivo de exportación no disponible.'}</p>
          )}
          <p>El modelo oficial sigue vigente. Cargue únicamente archivos .joblib de origen confiable.</p>
        </section>
      </div>

      <div className="lab-exploracion-menu evaluacion-menu" role="group" aria-label="Vistas de evaluación">
        {VISTAS.map(([id, titulo]) => (
          <button type="button" key={id} aria-pressed={vista === id}
            aria-controls="evaluacion-vista" onClick={() => setVista(id)}>{titulo}</button>
        ))}
      </div>

      <section id="evaluacion-vista" className="evaluacion-panel" aria-labelledby="evaluacion-vista-titulo">
        <h3 id="evaluacion-vista-titulo">{VISTAS.find(([id]) => id === vista)?.[1]}</h3>
        {vista === 'comparacion' && <>
          {resultado.comparacion.length ? <>
            <TablaComparacion filas={resultado.comparacion} elegido={resultado.elegido} metricas={METRICAS_PRINCIPALES} />
            <p>AP resume precisión y sensibilidad. ROC-AUC mide discriminación. F1 combina precisión y sensibilidad.
              Estas métricas no certifican utilidad clínica.</p>
            <div className="evaluacion-desgloses">
              <details>
                <summary>Métricas adicionales y umbral</summary>
                <TablaComparacion filas={resultado.comparacion} elegido={resultado.elegido} metricas={METRICAS_ADICIONALES} />
              </details>
              <details>
                <summary>Matriz de confusión en prueba</summary>
                <TablaComparacion filas={resultado.comparacion} elegido={resultado.elegido} metricas={MATRIZ} decimales={0} />
              </details>
            </div>
          </> : <p>No hay métricas de comparación disponibles.</p>}
        </>}

        {vista === 'particiones' && (
          resultado.particiones.length ? (
            <table className="evaluacion-tabla">
              <thead><tr><th scope="col">Conjunto</th><th scope="col">Registros</th>
                <th scope="col">Pacientes</th><th scope="col">Prevalencia</th></tr></thead>
              <tbody>{resultado.particiones.map(fila => (
                <tr key={fila.conjunto}>
                  <th scope="row">{NOMBRES_CONJUNTOS[fila.conjunto] ?? fila.conjunto}</th>
                  <td>{numero(fila.registros, 0)}</td><td>{numero(fila.pacientes, 0)}</td>
                  <td>{numero(fila.prevalencia * 100, 2)} %</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p>No hay particiones disponibles.</p>
        )}

        {vista === 'busqueda' && <>
          {resultado.busqueda.length ? (
            <div className="evaluacion-configs">
              {resultado.busqueda.map(fila => (
                <article key={fila.modelo + ':' + fila.configuracion} className="evaluacion-config">
                  <h4>{fila.modelo}</h4>
                  <p>Configuración {fila.configuracion}</p>
                  <dl>
                    <div><dt>AP en entrenamiento</dt><dd>{numero(fila.AP_entrenamiento, 4)}</dd></div>
                    <div><dt>AP en validación</dt><dd>{numero(fila.AP_validacion, 4)}</dd></div>
                    <div><dt>ROC-AUC en validación</dt><dd>{numero(fila.ROC_AUC_validacion, 4)}</dd></div>
                    <div><dt>Brecha de AP</dt><dd>{numero(fila.brecha_AP, 4)}</dd></div>
                  </dl>
                  <details><summary>Ver hiperparámetros</summary><code>{fila.parametros}</code></details>
                </article>
              ))}
            </div>
          ) : <p>No hay configuraciones disponibles.</p>}
        </>}
      </section>
    </div>
  )
}
