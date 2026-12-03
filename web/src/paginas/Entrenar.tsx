import { FileUp, GitBranch, Network, SlidersHorizontal } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Encabezado } from '../componentes/Encabezado'
import { TextoRevelado } from '../componentes/core/TextoRevelado'
import { numero } from '../lib/formato'
import { EvaluacionExperimento, type ResultadoExperimento } from './EvaluacionExperimento'
import { useSesion } from '../lib/sesion'

/**
 * Pantalla 17: entrene usted el modelo.
 *
 * Idea de Iván. Lo valioso no es que entrene —el laboratorio de Streamlit ya
 * lo hacía— sino que la espera se convierta en la clase: el servidor manda una
 * línea por fase a medida que ocurre, y aquí se revela una lámina con cada una.
 *
 * Cuatro momentos enseñan en vez de solo informar, y el más importante es el
 * primero: si se elige partir al azar, se entrena de las dos formas y se
 * muestran los dos números juntos.
 */


type Perfil = { nombre: string; tipo: string; faltantes: number; distintos: number; resumen: string; frecuencias: [string, number][] }
function explorarCSV(texto: string) {
  const filas: string[][] = []
  let fila: string[] = [], campo = '', comillas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (c === '"') {
      if (comillas && texto[i + 1] === '"') { campo += '"'; i++ }
      else comillas = !comillas
    } else if (!comillas && (c === ',' || c === '\n' || c === '\r')) {
      fila.push(campo); campo = ''
      if (c !== ',') { if (fila.some(v => v.trim())) filas.push(fila); fila = []; if (c === '\r' && texto[i+1] === '\n') i++ }
    } else campo += c
  }
  if (comillas) throw new Error('CSV con comillas sin cerrar.')
  fila.push(campo)
  if (fila.some(v => v.trim())) filas.push(fila)
  const nombres = filas.shift()?.map(v => v.trim().replace(/^\uFEFF/, '')) ?? []
  if (!filas.length || nombres.length < 2 || new Set(nombres).size !== nombres.length || filas.some(f => f.length !== nombres.length)) throw new Error('CSV vacío o con estructura inconsistente.')
  const ausente = (v: string) => ['', '?', 'null', 'nan', 'n/a'].includes(v.trim().toLowerCase())
  const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
  const perfiles: Perfil[] = nombres.map((nombre, j) => {
    const valores = filas.map(f => f[j].trim()).filter(v => !ausente(v))
    const conteo = new Map<string, number>()
    for (const v of valores) conteo.set(v, (conteo.get(v) ?? 0) + 1)
    const id = /(^id$|_id$|_nbr$|^id_)/i.test(nombre)
    const objetivo = ['readmitted', 'y'].includes(nombre)
    const cuant = !id && !objetivo && valores.length > 0 && valores.every(v => Number.isFinite(Number(v)))
    const frecuencias = [...conteo.entries()].sort((a,b) => b[1]-a[1]).slice(0,10)
    let resumen = id ? 'Identificador: útil para agrupación, no como predictor directo.' : frecuencias.length ? 'Categoría más frecuente: ' + frecuencias[0][0] + ' (' + fmt(100*frecuencias[0][1]/valores.length) + '% de valores presentes).' : 'Sin valores presentes.'
    if (cuant) {
      const nums = valores.map(Number).sort((a,b)=>a-b)
      const media = nums.reduce((a,b)=>a+b,0)/nums.length
      const q = (p: number) => { const k=(nums.length-1)*p, i=Math.floor(k); return nums[i]+(nums[Math.ceil(k)]-nums[i])*(k-i) }
      const de = Math.sqrt(nums.reduce((a,b)=>a+(b-media)**2,0)/nums.length)
      resumen = 'Media: '+fmt(media)+' · Mediana: '+fmt(q(.5))+' · Desviación estándar: '+fmt(de)+' · Q1: '+fmt(q(.25))+' · Q3: '+fmt(q(.75))+' · Rango: '+fmt(nums[0])+'–'+fmt(nums[nums.length-1])+'. '+(media>q(.5)?'La media supera la mediana; revisar valores altos.':media<q(.5)?'La media es menor que la mediana; revisar valores bajos.':'Media y mediana coinciden.')
    }
    return {nombre,tipo:id?'Identificador':objetivo?'Objetivo':cuant?'Cuantitativa':'Categórica',faltantes:filas.length-valores.length,distintos:conteo.size,resumen,frecuencias:id?[]:frecuencias}
  })
  const indiceObjetivo = nombres.includes('readmitted') ? nombres.indexOf('readmitted') : nombres.indexOf('y')
  const nombreObjetivo = nombres[indiceObjetivo]
  const categorias = nombreObjetivo === 'readmitted' ? ['<30', '>30', 'NO'] : ['1', '0']
  const conteoObjetivo = categorias.map(valor => ({
    valor,
    cantidad: filas.filter(f => {
      const etiqueta = f[indiceObjetivo]?.trim()
      return nombreObjetivo === 'y' ? !!etiqueta && !ausente(etiqueta) && Number(etiqueta) === Number(valor) : etiqueta === valor
    }).length,
  }))
  const validos = conteoObjetivo.reduce((s,c)=>s+c.cantidad,0)
  const objetivo = { nombre: nombreObjetivo, categorias: conteoObjetivo, validos, invalidos: filas.length-validos, positivos: conteoObjetivo[0].cantidad }
  return {objetivo,total:filas.length, duplicados:filas.length-new Set(filas.map(f=>JSON.stringify(f))).size, perfiles}
}

type Auditoria = { originales:number; conservados:number; auditoria:{motivo:string;cantidad:number;registros:number[]}[] }
type Preparacion = Auditoria & {permitidas:string[];numericas:string[];categoricas:string[];ausentes:Record<string,number>}
interface Fase {
  n: number
  titulo: string
  estado: 'corriendo' | 'listo' | 'error'
  cifra?: string
  detalle?: string
  segundos?: number
}

interface Leccion {
  clave: string
  titulo: string
  texto: string
  cifras?: { v: string; n: string }[]
  tabla?: {
    umbral: number
    alertados: number
    pct_alertados: number
    detecta: number
    acierta: number
  }[]
}

interface Cierre {
  suyo: number
  oficial: number
  segundos: number
  texto: string
}

export function ajustarReparto(prev: number[], indice: number, valor: number): number[] {
  const v = Math.max(5, Math.min(90, Math.round(valor)))
  const [a,b] = [0,1,2].filter(i=>i!==indice)
  const libre = 90-v
  const pa = prev[a]-5, pb = prev[b]-5
  const nuevo = [...prev]
  nuevo[indice]=v
  nuevo[a]=5+Math.round(libre*(pa+pb>0?pa/(pa+pb):0.5))
  nuevo[b]=100-v-nuevo[a]
  return nuevo
}
function TarjetaFase({titulo,resumen,children,abierta,onAbrir}:{titulo:string;resumen:string;children:ReactNode;abierta:boolean;onAbrir:()=>void}) {
  return <section className="lab-fase tarjeta"><button type="button" className="lab-cabecera" aria-expanded={abierta} onClick={onAbrir}><span><strong>{titulo}</strong><small>{resumen}</small></span><span aria-hidden="true">{abierta?'−':'+'}</span></button><div className="lab-cuerpo" hidden={!abierta}>{children}</div></section>
}
const CONJUNTOS = [
  { nombre: 'Entrenamiento', color: '#3973c9' },
  { nombre: 'Validación', color: '#148278' },
  { nombre: 'Prueba', color: '#ad6516' },
] as const
const REPARTO_INICIAL = [70, 15, 15]

const VISTAS_ANALISIS = [
  ['calidad', 'Calidad y tipos de variables'],
  ['distribucion', 'Estadística descriptiva y distribución'],
  ['reingreso', 'Variable objetivo: reingreso a 30 días'],
  ['hallazgos', 'Hallazgos y recomendaciones'],
] as const
const VARIABLES_POR_PAGINA = 8
const LIMPIEZA_POR_PAGINA = 6

function Paginacion({ nombre, pagina, porPagina, total, cambiar }: {
  nombre: string
  pagina: number
  porPagina: number
  total: number
  cambiar: (pagina: number) => void
}) {
  if (total <= porPagina) return null
  const inicio = pagina * porPagina
  const fin = Math.min(inicio + porPagina, total)
  return (
    <nav className="lab-exploracion-paginas" aria-label={nombre}>
      <button type="button" className="pastilla pastilla-contorno pastilla-sm"
        disabled={inicio === 0} onClick={() => cambiar(pagina - 1)}>Anterior</button>
      <span aria-live="polite">{inicio + 1}–{fin} de {total}</span>
      <button type="button" className="pastilla pastilla-contorno pastilla-sm"
        disabled={fin === total} onClick={() => cambiar(pagina + 1)}>Siguiente</button>
    </nav>
  )
}

function motivoExclusion(perfil: Perfil, total: number, permitidas: string[]) {
  if (perfil.tipo === 'Objetivo') return 'Etiqueta, no predictor'
  if (perfil.nombre === 'patient_nbr') return 'Se conserva para agrupar pacientes'
  if (perfil.nombre === 'encounter_id') return 'Identificador de hospitalización'
  if (!permitidas.includes(perfil.nombre)) return 'No admitida por el modelo'
  if (perfil.distintos <= 1) return 'Constante o vacía'
  if (perfil.faltantes / total >= .3) return 'Alta proporción de ausentes (30% o más)'
  return 'No seleccionada'
}

function descargarRegistros(registros: number[]) {
  const csv = ['registro', ...registros].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = 'registros-excluidos.csv'
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Entrenar() {
  const { sesion } = useSesion()
  const puedeEntrenar = sesion?.permisos.includes('Entrenar en vivo') ?? false

  const [fases, setFases] = useState<Fase[]>([])
  const [lecciones, setLecciones] = useState<Leccion[]>([])
  const [avisos, setAvisos] = useState<string[]>([])
  const [cierre, setCierre] = useState<Cierre | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [corriendo, setCorriendo] = useState(false)
  const [preparacion,setPreparacion] = useState<Preparacion|null>(null)
  const [auditoria,setAuditoria] = useState<Auditoria|null>(null)
  const [seleccion, setSeleccion] = useState<string[]>([])
  const [filtroPredictor, setFiltroPredictor] = useState('')
  const [columnasLimpieza, setColumnasLimpieza] = useState<'excluidas' | 'conservadas'>('excluidas')
  const [paginaLimpieza, setPaginaLimpieza] = useState(0)
  const [reparto, setReparto] = useState(REPARTO_INICIAL)
  const [abierta, setAbierta] = useState<number | null>(1)
  const alternar = (n:number)=>setAbierta(prev=>prev===n?null:n)
  const [busqueda, setBusqueda] = useState(2)
  const [resultado, setResultado] = useState<ResultadoExperimento | null>(null)
  const [exportacion, setExportacion] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [perfil, setPerfil] = useState<ReturnType<typeof explorarCSV> | null>(null)
  const [columna, setColumna] = useState('')
  const [vista, setVista] = useState<(typeof VISTAS_ANALISIS)[number][0]>('calidad')
  const [paginaVariables, setPaginaVariables] = useState(0)
  const [archivoEnAnalisis, setArchivoEnAnalisis] = useState<string | null>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const profundidadArrastre = useRef(0)
  const cargaEnCurso = useRef(false)
  const cargaBloqueada = corriendo || archivoEnAnalisis !== null

  function recibirArchivos(archivos: FileList | null) {
    if (cargaBloqueada || cargaEnCurso.current || !archivos?.length) return
    if (archivos.length !== 1) {
      setError('Seleccione o arrastre un solo archivo CSV.')
      return
    }
    const f = archivos[0]
    if (!/\.csv$/i.test(f.name)) {
      setError('El archivo debe tener extensión .csv.')
      return
    }
    if (f.size === 0 || f.size > 20 * 1024 * 1024) {
      setError(f.size === 0 ? 'El archivo CSV está vacío.' : 'El archivo supera 20 MB.')
      return
    }
    void cargar(f)
  }

  async function cargar(f: File) {
    if (cargaEnCurso.current || corriendo) return
    cargaEnCurso.current = true
    setArchivo(null); setPerfil(null); setPreparacion(null); setAuditoria(null); setResultado(null); setExportacion(""); setError(null); setArchivoEnAnalisis(f.name)
    setFases([]); setLecciones([]); setAvisos([]); setCierre(null)
    setVista('calidad')
    setPaginaVariables(0)
    setFiltroPredictor('')
    setColumnasLimpieza('excluidas')
    setPaginaLimpieza(0)
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error('El archivo supera 20 MB.')
      const p = explorarCSV(await f.text())
      const cuerpo = new FormData()
      cuerpo.append('archivo',f)
      const respuesta = await fetch('/api/experimento/preparar',{method:'POST',body:cuerpo,credentials:'include'})
      if(!respuesta.ok){const e=await respuesta.json().catch(()=>null);throw new Error(typeof e?.detail==='string'?e.detail:'No se pudo preparar el dataset en el servidor.')}
      const prep:Preparacion = await respuesta.json()
      setPreparacion(prep);setAuditoria(prep)
      setSeleccion(p.perfiles.filter(v=>prep.permitidas.includes(v.nombre) && v.faltantes/p.total<.3 && v.distintos>1).map(v=>v.nombre))
      setPerfil(p); setColumna(p.perfiles.find(v=>v.tipo==='Objetivo')?.nombre ?? p.perfiles[0].nombre); setArchivo(f); setAbierta(2)

    } catch(e) { setError(e instanceof Error ? e.message : 'No se pudo analizar el CSV.') }
    finally { cargaEnCurso.current = false; setArchivoEnAnalisis(null) }
  }
  const actual = perfil?.perfiles.find(v=>v.nombre===columna)
  const ausentes = perfil?.perfiles.filter(p => p.faltantes / perfil.total >= .3) ?? []
  const identificadores = perfil?.perfiles.filter(p => p.tipo === 'Identificador') ?? []
  const inicioVariables = paginaVariables * VARIABLES_POR_PAGINA
  const finVariables = Math.min(inicioVariables + VARIABLES_POR_PAGINA, perfil?.perfiles.length ?? 0)
  const predictores = perfil?.perfiles.filter(p => preparacion?.permitidas.includes(p.nombre)) ?? []
  const filtro = filtroPredictor.trim().toLowerCase()
  const predictoresVisibles = predictores.filter(p => p.nombre.toLowerCase().includes(filtro))
  const excluidas = perfil?.perfiles.filter(p => !seleccion.includes(p.nombre)) ?? []
  const totalColumnasLimpieza = columnasLimpieza === 'excluidas' ? excluidas.length : seleccion.length
  const inicioLimpieza = paginaLimpieza * LIMPIEZA_POR_PAGINA
  const finLimpieza = inicioLimpieza + LIMPIEZA_POR_PAGINA
  const totalRegistros = perfil?.total ?? 0
  const estimadosEntrenamiento = Math.round(totalRegistros * reparto[0] / 100)
  const estimadosValidacion = Math.round(totalRegistros * reparto[1] / 100)
  const registrosEstimados = [
    estimadosEntrenamiento,
    estimadosValidacion,
    totalRegistros - estimadosEntrenamiento - estimadosValidacion,
  ]
  const entrada = useRef<HTMLInputElement | null>(null)

  async function entrenar(archivo: File) {
    setFases([])
    setLecciones([])
    setAvisos([])
    setCierre(null)
    setError(null)
    setCorriendo(true)
    setAbierta(7)

    const cuerpo = new FormData()
    cuerpo.append('archivo', archivo)
    cuerpo.append('columnas', JSON.stringify(seleccion))
    cuerpo.append('reparto', reparto.join(','))
    cuerpo.append('busqueda', String(busqueda))
    setResultado(null); setExportacion('')
    let recibido = false

    try {
      const respuesta = await fetch('/api/experimento', {
        method: 'POST',
        body: cuerpo,
        credentials: 'include',
      })
      if (!respuesta.ok || !respuesta.body) {
        const cuerpoError = await respuesta.json().catch(() => null)
        throw new Error(cuerpoError?.detail ?? 'No se pudo empezar el entrenamiento.')
      }

      // El servidor manda una linea de JSON por fase. Se lee a medida que
      // llega: si se esperara al final, la espera no enseñaria nada.
      const lector = respuesta.body.getReader()
      const decodificador = new TextDecoder()
      let resto = ''

      for (;;) {
        const { done, value } = await lector.read()
        if (done) break
        resto += decodificador.decode(value, { stream: true })
        const lineas = resto.split('\n')
        // La ultima puede estar partida a la mitad: se guarda para la proxima.
        resto = lineas.pop() ?? ''

        for (const linea of lineas) {
          if (!linea.trim()) continue
          let evento: Record<string, unknown>
          try {
            evento = JSON.parse(linea)
          } catch {
            continue
          }
          if (evento.tipo === 'fase') {
            const f = evento as unknown as Fase
            setFases((previas) => {
              const sinEsta = previas.filter((p) => p.n !== f.n)
              return [...sinEsta, f].sort((a, b) => a.n - b.n)
            })
          } else if (evento.tipo === 'leccion') {
            setLecciones((l) => [...l, evento as unknown as Leccion])
          } else if (evento.tipo === 'aviso') {
            setAvisos((a) => [...a, String(evento.mensaje)])
          } else if (evento.tipo === 'cierre') {
            setCierre(evento as unknown as Cierre)
          } else if (evento.tipo === 'experimento') {
            recibido = true; setResultado(evento as unknown as ResultadoExperimento); setAbierta(8)
          } else if (evento.tipo === 'exportacion') {
            setExportacion(String(evento.contenido))
          } else if (evento.tipo === 'auditoria') {
            setAuditoria(evento as unknown as Auditoria)
          } else if (evento.tipo === 'error') {
            recibido = true; setError(String(evento.mensaje)); setFases(prev=>prev.map(f=>f.estado==='corriendo'?{...f,estado:'error'}:f)); setAbierta(7)
          }
        }
      }
      if (!recibido) throw new Error('La conexión terminó sin recibir resultados del entrenamiento.')
    } catch (e) {
      setFases(prev=>prev.map(f=>f.estado==='corriendo'?{...f,estado:'error'}:f)); setAbierta(7)
      setError(e instanceof Error ? e.message : 'El entrenamiento falló.')
    } finally {
      setCorriendo(false)
    }
  }

  return (
    <div>
      <Encabezado antetitulo="Aprender haciendo" titulo="Laboratorio de IA">
        <p>
          Suba un CSV en crudo, explore sus datos y decida cuándo iniciar el entrenamiento. No es
          una simulación: el modelo se entrena de verdad en el servidor, y la espera es la
          clase.
        </p>
      </Encabezado>

      {!puedeEntrenar ? (
        <p className="aviso-e">
          Entrenar consume el servidor, así que está reservado a coordinación. Si quiere ver el
          recorrido, pídale a la coordinación del programa que lo corra: enseña lo mismo.
        </p>
      ) : (
        <>
          <div className="lab-flujo"><TarjetaFase titulo="01 · Carga del dataset" resumen={archivo?archivo.name:"Seleccionar CSV original"} abierta={abierta===1} onAbrir={()=>alternar(1)}><section className="preparar lab-carga">
            <div className="lab-carga-intro">
              <h2>Dataset original</h2>
              <p className="texto-e">Cargue el CSV en crudo para explorar sus datos. Las particiones se agrupan por paciente para evitar fuga de información.</p>
            </div>
            <div
              className={'zona-e lab-zona-csv' + (arrastrando && !cargaBloqueada ? ' arrastrando' : '')}
              aria-busy={archivoEnAnalisis !== null}
              onDragEnter={e => {
                e.preventDefault()
                if (!cargaBloqueada && e.dataTransfer.types.includes('Files')) {
                  profundidadArrastre.current += 1
                  setArrastrando(true)
                }
              }}
              onDragOver={e => {
                e.preventDefault()
                e.dataTransfer.dropEffect = cargaBloqueada ? 'none' : 'copy'
              }}
              onDragLeave={e => {
                e.preventDefault()
                profundidadArrastre.current = Math.max(0, profundidadArrastre.current - 1)
                if (profundidadArrastre.current === 0) setArrastrando(false)
              }}
              onDrop={e => {
                e.preventDefault()
                profundidadArrastre.current = 0
                setArrastrando(false)
                recibirArchivos(e.dataTransfer.files)
              }}
            >
              <FileUp size={32} strokeWidth={1.7} aria-hidden="true" />
              <h3>{arrastrando && !cargaBloqueada ? 'Suelte el archivo aquí' : 'Arrastre y suelte su archivo CSV aquí'}</h3>
              <p className="nota-zona">o seleccione un archivo desde su dispositivo</p>
              <button type="button" className="pastilla pastilla-rellena" disabled={cargaBloqueada}
                onClick={() => entrada.current?.click()}>
                {archivo ? 'Cambiar archivo CSV' : 'Seleccionar archivo CSV'}
              </button>
              <input ref={entrada} type="file" accept=".csv,text/csv" hidden
                disabled={cargaBloqueada}
                onChange={e => {
                  recibirArchivos(e.target.files)
                  e.target.value = ''
                }}
              />
              <p className="nota-zona lab-requisitos-csv">CSV · Máximo 20 MB · Requiere <code>patient_nbr</code> y <code>readmitted</code> o <code>y</code>.</p>
              {archivo && <p className="lab-archivo-csv">Archivo seleccionado: <strong>{archivo.name}</strong></p>}
              {archivoEnAnalisis && <p role="status">Analizando el archivo…</p>}
              {corriendo && <p role="status">Entrenamiento en curso. La carga está deshabilitada.</p>}
            </div>
          </section></TarjetaFase>

          {archivoEnAnalisis && (
            <section className="lab-carga-esqueleto tarjeta" aria-labelledby="lab-carga-titulo">
              <h2 id="lab-carga-titulo" className="tarjeta-titulo">Análisis exploratorio</h2>
              <p role="status">Analizando <strong>{archivoEnAnalisis}</strong>…</p>
              <div className="lab-esqueleto-contenido" aria-hidden="true">
                <div className="lab-exploracion-resumen">
                  {['archivo', 'registros', 'columnas', 'duplicados'].map(id => (
                    <div key={id}><span className="lab-esqueleto-linea" /><span className="lab-esqueleto-linea" /></div>
                  ))}
                </div>
                <div className="lab-exploracion-rejilla">
                  <div className="lab-esqueleto-menu">
                    {VISTAS_ANALISIS.map(([id]) => <span className="lab-esqueleto-linea" key={id} />)}
                  </div>
                  <div className="lab-esqueleto-tabla">
                    {['cabecera', 'fila1', 'fila2', 'fila3'].map(id => (
                      <span className="lab-esqueleto-linea" key={id} />
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}
          {perfil && archivo && <>
            <TarjetaFase titulo="02 · Análisis exploratorio" resumen="Resumen y perfiles de variables"
              abierta={abierta===2} onAbrir={()=>alternar(2)}>
              <div className="lab-exploracion">
                <dl className="lab-exploracion-resumen">
                  <div><dt>Archivo original</dt><dd>{archivo.name}</dd></div>
                  <div><dt>Registros</dt><dd>{numero(perfil.total, 0)}</dd></div>
                  <div><dt>Columnas</dt><dd>{numero(perfil.perfiles.length, 0)}</dd></div>
                  <div><dt>Duplicados exactos</dt><dd>{numero(perfil.duplicados, 0)}</dd></div>
                </dl>

                <div className="lab-exploracion-rejilla">
                  <div className="lab-exploracion-menu" role="group" aria-label="Vistas del análisis">
                    {VISTAS_ANALISIS.map(([id, titulo]) => (
                      <button key={id} type="button" aria-pressed={vista === id}
                        aria-controls="lab-vista-analisis" onClick={() => setVista(id)}>{titulo}</button>
                    ))}
                  </div>

                  <section id="lab-vista-analisis" className="lab-exploracion-vista" aria-labelledby="lab-vista-titulo">
                    <h3 id="lab-vista-titulo">{VISTAS_ANALISIS.find(([id]) => id === vista)?.[1]}</h3>
                    {vista === 'calidad' && <>
                      <div className="lab-tabla-datos lab-tabla-calidad">
                        <table className="tabla-l">
                          <thead><tr><th>Variable</th><th>Tipo</th><th className="lab-celda-numero">Ausentes</th><th className="lab-celda-numero">Distintos</th></tr></thead>
                          <tbody>{perfil.perfiles.slice(inicioVariables, finVariables).map(p => (
                            <tr key={p.nombre}><td>{p.nombre}</td><td>{p.tipo}</td>
                              <td className="lab-celda-numero">{numero(100 * p.faltantes / perfil.total, 1)}%</td>
                              <td className="lab-celda-numero">{numero(p.distintos, 0)}</td></tr>
                          ))}</tbody>
                        </table>
                      </div>
                      <Paginacion nombre="Paginación de variables" pagina={paginaVariables}
                        porPagina={VARIABLES_POR_PAGINA} total={perfil.perfiles.length} cambiar={setPaginaVariables} />
                    </>}

                    {vista === 'distribucion' && (
                      <label className="lab-variable">Variable
                        <select className="campo" value={columna} onChange={e => setColumna(e.target.value)}>
                          {perfil.perfiles.map(p => <option key={p.nombre}>{p.nombre}</option>)}
                        </select>
                      </label>
                    )}

                    {vista === 'distribucion' && actual && <>
                      <p>{actual.resumen}</p>
                      <ul className="lab-distribucion">
                        {actual.frecuencias.map(([valor, cantidad]) => {
                          const porcentaje = 100 * cantidad / (perfil.total - actual.faltantes)
                          return <li key={valor}>
                            <div><span>{valor}</span><strong>{numero(cantidad, 0)} ({numero(porcentaje, 1)}%)</strong></div>
                            <div className="lab-frecuencia" aria-hidden="true"><span style={{ width: porcentaje + '%' }} /></div>
                          </li>
                        })}
                      </ul>
                      {actual.tipo === 'Objetivo' && <p>Revise el desbalance y compare sensibilidad y precisión.</p>}
                    </>}

                    {vista === 'reingreso' && <>
                      {perfil.objetivo.nombre ? <>
                        <p><strong>Variable objetivo: <code>{perfil.objetivo.nombre}</code></strong>. Representa el desenlace que queremos predecir: si una hospitalización termina en un reingreso antes de 30 días del alta.</p>
                        <p>Es un problema de clasificación binaria: 1 indica reingreso antes de 30 días y 0 indica que no se observó ese desenlace. La etiqueta sirve para entrenar y evaluar, nunca como predictor.</p>
                        <ul className="lab-distribucion">
                          {perfil.objetivo.categorias.map(({valor,cantidad})=>{
                            const porcentaje=perfil.objetivo.validos ? 100*cantidad/perfil.objetivo.validos : 0
                            const etiqueta=valor==='<30'||valor==='1'?'Reingreso antes de 30 días (clase 1)':valor==='>30'?'Reingreso posterior (clase 0)':valor==='NO'?'Sin reingreso registrado (clase 0)':'Sin reingreso antes de 30 días (clase 0)'
                            return <li key={valor}><div><span><code>{valor}</code> · {etiqueta}</span><strong>{numero(cantidad,0)} ({numero(porcentaje,1)}%)</strong></div><div className="lab-frecuencia" aria-hidden="true"><span style={{width:porcentaje+'%'}}/></div></li>
                          })}
                        </ul>
                        {perfil.objetivo.invalidos>0 && <p>{numero(perfil.objetivo.invalidos,0)} etiquetas ausentes o inválidas; no forman parte de los porcentajes y se excluyen en la limpieza.</p>}
                        {perfil.objetivo.validos>0 ? <p><strong>Razón de interés:</strong> identificar hospitalizaciones con mayor riesgo para priorizar el seguimiento después del alta. En el CSV original, la clase positiva representa {numero(100*perfil.objetivo.positivos/perfil.objetivo.validos,1)}% de las etiquetas válidas. {perfil.objetivo.positivos===0||perfil.objetivo.positivos===perfil.objetivo.validos?'Solo se observa una clase; no es suficiente para entrenar una clasificación binaria.':<>Un clasificador que siempre elija la clase mayoritaria alcanzaría {numero(100*Math.max(perfil.objetivo.positivos,perfil.objetivo.validos-perfil.objetivo.positivos)/perfil.objetivo.validos,1)}% de exactitud. Por eso se revisan también sensibilidad, precisión y Average Precision.</>}</p>:<p>No hay etiquetas válidas para calcular la distribución.</p>}
                        <p className="tarjeta-sub">Distribución descriptiva del CSV original, antes de la limpieza y partición. No demuestra utilidad clínica.</p>
                      </>:<p>No se encontró la variable objetivo readmitted o y.</p>}
                    </>}

                    {vista === 'hallazgos' && (
                      ausentes.length || identificadores.length || perfil.duplicados > 0 ?
                        <ul className="lab-hallazgos">
                          {ausentes.map(p => <li key={p.nombre}><strong>{p.nombre}</strong>
                            <p>{numero(100 * p.faltantes / perfil.total, 1)}% ausente. Revise si conviene excluir la variable o imputar sus valores.</p></li>)}
                          {identificadores.map(p => <li key={p.nombre}><strong>{p.nombre}</strong>
                            <p>{numero(p.distintos, 0)} identificadores distintos. Excluya la variable como predictor y revise la agrupación por paciente.</p></li>)}
                          {perfil.duplicados > 0 && <li>Revise los duplicados exactos antes de depurar.</li>}
                        </ul> : <p>No se detectaron duplicados, identificadores ni variables con 30% o más de valores ausentes.</p>
                    )}
                  </section>
                </div>

                <footer className="lab-exploracion-pie">
                  <p>El CSV original permanece intacto. Los hallazgos son descriptivos. Confirme los predictores durante el entrenamiento.</p>
                  <button type="button" className="pastilla pastilla-rellena" onClick={()=>setAbierta(3)}>
                    Continuar a selección
                  </button>
                </footer>
              </div>
            </TarjetaFase>
            <TarjetaFase titulo="03 · Selección de características" resumen={seleccion.length + ' predictores seleccionados'}
              abierta={abierta === 3} onAbrir={() => alternar(3)}>
              <div className="lab-seleccion">
                <div className="lab-seleccion-cabecera">
                  <p aria-live="polite"><strong>{seleccion.length} de {predictores.length}</strong> predictores seleccionados</p>
                  <label className="lab-variable">Buscar por nombre
                    <input className="campo" type="search" value={filtroPredictor}
                      onChange={e => setFiltroPredictor(e.target.value)} />
                  </label>
                </div>
                <div className="lab-predictores" role="group" aria-label="Predictores disponibles">
                  {predictoresVisibles.map(p => (
                    <label key={p.nombre}>
                      <input type="checkbox" disabled={corriendo} checked={seleccion.includes(p.nombre)}
                        onChange={e => {
                          const marcada = e.target.checked
                          setSeleccion(prev => marcada ? [...prev, p.nombre] : prev.filter(c => c !== p.nombre))
                          setPaginaLimpieza(0)
                        }} />
                      <span>{p.nombre}</span>
                    </label>
                  ))}
                </div>
                {!predictoresVisibles.length && <p role="status">
                  {filtro ? 'No hay predictores que coincidan con la búsqueda.' : 'El CSV no contiene predictores admitidos.'}
                </p>}
                <footer className="lab-exploracion-pie">
                  <p>Las columnas excluidas se detallan en la etapa de limpieza.</p>
                  <button type="button" className="pastilla pastilla-rellena" onClick={() => setAbierta(4)}>
                    Continuar a limpieza
                  </button>
                </footer>
              </div>
            </TarjetaFase>

            <TarjetaFase titulo="04 · Limpieza"
              resumen={auditoria ? numero(auditoria.originales - auditoria.conservados, 0) + ' registros excluidos · ' + seleccion.length + ' predictores' : 'Reglas del protocolo'}
              abierta={abierta === 4} onAbrir={() => alternar(4)}>
              <div className="lab-limpieza">
                {auditoria && (
                  <dl className="lab-exploracion-resumen lab-limpieza-resumen">
                    <div><dt>Registros originales</dt><dd>{numero(auditoria.originales, 0)}</dd></div>
                    <div><dt>Registros excluidos</dt><dd>{numero(auditoria.originales - auditoria.conservados, 0)}</dd></div>
                    <div><dt>Registros conservados</dt><dd>{numero(auditoria.conservados, 0)}</dd></div>
                  </dl>
                )}
                <div className="lab-limpieza-rejilla">
                  {auditoria && (
                    <section className="lab-exploracion-vista" aria-labelledby="lab-motivos-titulo">
                      <h3 id="lab-motivos-titulo">Registros excluidos por motivo</h3>
                      <ul className="lab-motivos">
                        {auditoria.auditoria.map(({ motivo, cantidad, registros }) => (
                          <li key={motivo}>
                            <div><span>{motivo}</span><strong>{numero(cantidad, 0)}</strong></div>
                            {registros.length > 0 && (
                              <details>
                                <summary>Ver registros del CSV</summary>
                                <p>Filas sin contar el encabezado: {registros.slice(0, 30).join(', ')}
                                  {cantidad > 30 ? '…' : ''}</p>
                                <button type="button" className="pastilla pastilla-contorno pastilla-sm"
                                  onClick={() => descargarRegistros(registros)}>Descargar lista completa</button>
                              </details>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <section className="lab-exploracion-vista" aria-labelledby="lab-columnas-titulo">
                    <h3 id="lab-columnas-titulo">Columnas del entrenamiento</h3>
                    <div className="lab-exploracion-menu lab-columnas-menu" role="group" aria-label="Estado de las columnas">
                      {(['excluidas', 'conservadas'] as const).map(estado => (
                        <button type="button" key={estado} aria-pressed={columnasLimpieza === estado}
                          aria-controls="lab-columnas-listado"
                          onClick={() => { setColumnasLimpieza(estado); setPaginaLimpieza(0) }}>
                          {estado === 'excluidas' ? 'Excluidas (' + excluidas.length + ')' : 'Conservadas (' + seleccion.length + ')'}
                        </button>
                      ))}
                    </div>
                    <div id="lab-columnas-listado" className="lab-tabla-datos lab-tabla-limpieza">
                      {totalColumnasLimpieza ? (
                        <table className="tabla-l">
                          <thead><tr><th>Columna</th>
                            <th>{columnasLimpieza === 'excluidas' ? 'Motivo' : 'Tratamiento'}</th>
                            <th className="lab-celda-numero">
                              {columnasLimpieza === 'excluidas' ? 'Ausentes originales' : 'Ausentes tras depuración'}
                            </th>
                          </tr></thead>
                          <tbody>{columnasLimpieza === 'excluidas'
                            ? excluidas.slice(inicioLimpieza, finLimpieza).map(p => (
                              <tr key={p.nombre}><td>{p.nombre}</td>
                                <td>{motivoExclusion(p, perfil.total, preparacion?.permitidas ?? [])}</td>
                                <td className="lab-celda-numero">{numero(p.faltantes, 0)}</td></tr>
                            ))
                            : seleccion.slice(inicioLimpieza, finLimpieza).map(nombre => (
                              <tr key={nombre}><td>{nombre}</td>
                                <td>{preparacion?.numericas.includes(nombre) ? 'MLP: mediana; GB: admite ausentes' : 'Categoría Ausente'}</td>
                                <td className="lab-celda-numero">{numero(preparacion?.ausentes[nombre] ?? 0, 0)}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      ) : <p>No hay columnas {columnasLimpieza}.</p>}
                    </div>
                    <Paginacion nombre="Paginación de columnas de limpieza" pagina={paginaLimpieza}
                      porPagina={LIMPIEZA_POR_PAGINA} total={totalColumnasLimpieza} cambiar={setPaginaLimpieza} />
                  </section>
                </div>
                <footer className="lab-exploracion-pie">
                  <p>La limpieza sigue los motivos de exclusión del protocolo. La imputación se ajusta con los datos de entrenamiento.</p>
                  <button type="button" className="pastilla pastilla-rellena" onClick={() => setAbierta(5)}>
                    Continuar a partición
                  </button>
                </footer>
              </div>
            </TarjetaFase>

            <TarjetaFase titulo="05 · Distribución del dataset" resumen={reparto.join(' / ') + ' % · Total 100 %'}
              abierta={abierta === 5} onAbrir={() => alternar(5)}>
              <div className="lab-reparto">
                <div className="lab-reparto-rejilla">
                  {CONJUNTOS.map(({ nombre, color }, i) => (
                    <div className="lab-conjunto" key={nombre}>
                      <label className="lab-slider">
                        <span><strong>{nombre}</strong><b aria-hidden="true">{reparto[i]}%</b></span>
                        <input type="range" min={5} max={90} step={1} disabled={corriendo}
                          value={reparto[i]} aria-valuetext={reparto[i] + '%'} style={{ accentColor: color }}
                          onChange={e => {
                            const valor = Number(e.target.value)
                            setReparto(prev => ajustarReparto(prev, i, valor))
                          }} />
                      </label>
                      <p><strong>{numero(registrosEstimados[i], 0)}</strong> registros estimados</p>
                    </div>
                  ))}
                </div>

                <div className="lab-barra" aria-hidden="true">
                  {CONJUNTOS.map(({ nombre, color }, i) => (
                    <span key={nombre} style={{ flexBasis: reparto[i] + '%', background: color }} />
                  ))}
                </div>

                <footer className="lab-exploracion-pie">
                  <p>Mínimo de 5% por conjunto. Las estimaciones son previas a la limpieza y pueden variar al agrupar por paciente.</p>
                  <div className="lab-reparto-acciones">
                    <button type="button" className="pastilla pastilla-contorno pastilla-sm" disabled={corriendo}
                      onClick={() => setReparto(REPARTO_INICIAL)}>Restablecer 70 / 15 / 15</button>
                    <button type="button" className="pastilla pastilla-rellena" onClick={() => setAbierta(6)}>
                      Continuar a configuración
                    </button>
                  </div>
                </footer>
              </div>
            </TarjetaFase>

            <TarjetaFase titulo="06–08 · Transformación y entrenamiento"
              resumen={busqueda + (busqueda === 1 ? ' configuración' : ' configuraciones') + ' por modelo · GB y MLP'}
              abierta={abierta === 6} onAbrir={() => alternar(6)}>
              <div className="lab-transformacion">
                <div className="lab-transformacion-rejilla">
                  <section className="lab-modelo">
                    <h3><GitBranch size={19} aria-hidden="true" /> Gradient Boosting (GB)</h3>
                    <ul>
                      <li>Codificación ordinal de categorías</li>
                      <li>Admite valores numéricos ausentes</li>
                    </ul>
                  </section>
                  <section className="lab-modelo">
                    <h3><Network size={19} aria-hidden="true" /> Red neuronal (MLP)</h3>
                    <ul>
                      <li>Imputación por mediana y escalado de variables numéricas</li>
                      <li>Codificación one-hot de categorías</li>
                    </ul>
                  </section>
                  <section className="lab-modelo lab-configuracion">
                    <h3><SlidersHorizontal size={19} aria-hidden="true" /> Búsqueda de configuraciones</h3>
                    <label className="lab-variable">Configuraciones por modelo
                      <select className="campo" disabled={corriendo} value={busqueda}
                        onChange={e => setBusqueda(Number(e.target.value))}>
                        {[1, 2, 3].map(n => <option key={n}>{n}</option>)}
                      </select>
                    </label>
                    <p>Se comparan con el conjunto de validación.</p>
                  </section>
                </div>

                <footer className="lab-exploracion-pie">
                  <p>Las transformaciones se ajustan con los datos de entrenamiento.</p>
                  <button type="button" className="pastilla pastilla-rellena"
                    disabled={corriendo || !preparacion || !seleccion.length
                      || reparto.some(v => v < 5 || !Number.isInteger(v))
                      || reparto.reduce((a, b) => a + b, 0) !== 100
                      || !perfil.perfiles.some(p => p.tipo === 'Objetivo')}
                    onClick={() => void entrenar(archivo)}>
                    Limpiar, dividir y entrenar GB y MLP
                  </button>
                </footer>
              </div>
            </TarjetaFase>
          </>}
          </div>
          {avisos.map((a, i) => (
            <p key={i} className="aviso-e">
              {a}
            </p>
          ))}
          {error && <p className="error-e" role="alert">{error}</p>}

          {fases.length > 0 && (
            <TarjetaFase titulo="Progreso de ejecución" resumen={corriendo?"Entrenamiento en curso":error?"Ejecución interrumpida":"Ejecución finalizada"} abierta={abierta===7} onAbrir={()=>alternar(7)}><section className="pista">
              {fases.map((f) => (
                <div key={f.n} className={f.estado === 'listo' ? 'fase-e lista' : 'fase-e'}>
                  <span className="fase-n">{String(f.n).padStart(2, '0')}</span>
                  <span className="fase-t">
                    {f.titulo}
                    {f.detalle && <em>{f.detalle}</em>}
                  </span>
                  <span className="fase-c">{f.cifra ?? (f.estado === 'corriendo' ? '…' : f.estado === 'error' ? 'Error' : '')}</span>
                  <span className="fase-s">
                    {f.segundos !== undefined ? `${numero(f.segundos, 1)} s` : ''}
                  </span>
                </div>
              ))}
            </section></TarjetaFase>
          )}

          {lecciones.map((l) => (
            <section key={l.clave} className="leccion">
              <p className="antetitulo">Lo que esto enseña</p>
              <h3>{l.titulo}</h3>
              {l.cifras && (
                <div className="cifras-l">
                  {l.cifras.map((c, i) => (
                    <div key={i}>
                      <div className="cifra-l-v">{c.v}</div>
                      <p>{c.n}</p>
                    </div>
                  ))}
                </div>
              )}
              {l.tabla && (
                <div className="tabla-envoltura">
                  <table className="tabla-l">
                    <thead>
                      <tr>
                        <th className="n">Umbral</th>
                        <th className="n">Alerta sobre</th>
                        <th className="n">Detecta</th>
                        <th className="n">Acierta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {l.tabla.map((f, i) => (
                        <tr key={i}>
                          <td className="n">{numero(f.umbral, 3)}</td>
                          <td className="n">{numero(f.pct_alertados * 100, 1)}&nbsp;%</td>
                          <td className="n">{numero(f.detecta * 100, 1)}&nbsp;%</td>
                          <td className="n">{numero(f.acierta * 100, 1)}&nbsp;%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <TextoRevelado className="texto-l" porPalabra={0.013}>
                {l.texto}
              </TextoRevelado>
            </section>
          ))}

          {resultado && (
            <TarjetaFase titulo="09–11 · Evaluación y exportación" resumen={resultado.elegido}
              abierta={abierta === 8} onAbrir={() => alternar(8)}>
              <EvaluacionExperimento resultado={resultado} exportacion={exportacion} preparandoExportacion={corriendo} />
            </TarjetaFase>
          )}
          {cierre && (
            <section className="cierre-e">
              <p className="antetitulo">Terminó en {numero(cierre.segundos, 1)} segundos</p>
              <div className="duelo-e">
                <div>
                  <div className="duelo-v">{numero(cierre.suyo, 4)}</div>
                  <p>el modelo que acaba de entrenar</p>
                </div>
                <div>
                  <div className="duelo-v">{numero(cierre.oficial, 4)}</div>
                  <p>el modelo oficial del proyecto</p>
                </div>
              </div>
              <p className="texto-e">{cierre.texto}</p>
            </section>
          )}
        </>
      )}

      <style>{`
.lab-flujo{display:grid;gap:8px;margin-top:12px}.lab-fase{min-width:0;overflow:hidden}.lab-cabecera{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;text-align:left;padding:14px 18px;border:0;background:transparent;color:var(--tinta);font:inherit;cursor:pointer}.lab-cabecera strong,.lab-cabecera small{display:block}.lab-cabecera small{color:var(--apagado);margin-top:4px}.lab-cabecera:focus-visible{outline:2px solid currentColor;outline-offset:-3px}.lab-cuerpo{padding:0 18px 18px}.lab-cuerpo[hidden]{display:none}.lab-cuerpo .preparar{margin-top:0;gap:16px}.lab-cuerpo .zona-e{padding:16px}.lab-cuerpo .opcion-p{margin-top:10px}.lab-cuerpo details{border:1px solid var(--filete);border-radius:8px;padding:10px;margin-top:8px}.lab-cuerpo summary{cursor:pointer;font-weight:600}.lab-cuerpo .tabla-envoltura{max-height:280px;overflow:auto}

        .lab-cabecera > span:first-child { min-width: 0; overflow-wrap: anywhere; }
        .lab-cabecera[aria-expanded='true'] { background: var(--superficie-2); }
        .lab-carga-esqueleto {
          display: grid;
          gap: 8px;
          padding: 14px 18px;
          min-width: 0;
        }
        .lab-carga-esqueleto p {
          color: var(--apagado);
          font-size: 14px;
          overflow-wrap: anywhere;
        }
        .lab-esqueleto-contenido, .lab-esqueleto-menu, .lab-esqueleto-tabla { display: grid; gap: 8px; }
        .lab-esqueleto-tabla { padding: 10px; border: 1px solid var(--filete); border-radius: 8px; }
        .lab-esqueleto-linea {
          display: block;
          height: 28px;
          border-radius: 6px;
          background: var(--filete);
          animation: lab-cargando 1.5s ease-in-out infinite alternate;
        }
        .lab-exploracion-resumen .lab-esqueleto-linea { height: 12px; width: 48%; }
        .lab-exploracion-resumen .lab-esqueleto-linea + .lab-esqueleto-linea {
          height: 18px;
          width: 73%;
          margin-top: 6px;
        }
        .lab-esqueleto-tabla .lab-esqueleto-linea:first-child { width: 52%; }
        @keyframes lab-cargando { from { opacity: .45; } to { opacity: .95; } }
        @media (prefers-reduced-motion: reduce) {
          .lab-esqueleto-linea { animation: none; }
        }
        .lab-exploracion { display: grid; gap: 14px; padding-top: 14px; }
        .lab-exploracion-resumen {
          display: grid;
          grid-template-columns: minmax(0, 1.6fr) repeat(3, minmax(0, 1fr));
          gap: 8px;
          margin: 0;
        }
        .lab-exploracion-resumen > div {
          min-width: 0;
          border: 1px solid var(--filete);
          border-radius: 8px;
          padding: 8px 12px;
          background: var(--superficie-2);
        }
        .lab-exploracion-resumen dt { color: var(--apagado); font-size: 13px; }
        .lab-exploracion-resumen dd {
          margin: 2px 0 0;
          font-size: 18px;
          font-weight: 800;
          overflow-wrap: anywhere;
        }
        .lab-exploracion-rejilla {
          display: grid;
          grid-template-columns: minmax(190px, 1fr) minmax(0, 3fr);
          gap: 12px;
          align-items: start;
        }
        .lab-exploracion-menu { display: grid; gap: 5px; }
        .lab-exploracion-menu button {
          font: inherit;
          font-size: 14px;
          font-weight: 700;
          color: var(--tinta);
          text-align: left;
          padding: 8px 10px;
          min-height: 40px;
          border: 1px solid var(--filete);
          border-radius: 8px;
          background: var(--superficie);
          cursor: pointer;
        }
        .lab-exploracion-menu button:hover { border-color: var(--acento); }
        .lab-exploracion-menu button[aria-pressed='true'] {
          color: var(--acento-texto);
          background: var(--acento-suave);
          border-color: var(--acento);
        }
        .lab-exploracion-vista {
          display: grid;
          gap: 8px;
          padding: 10px 12px;
          border: 1px solid var(--filete);
          border-radius: 8px;
          min-width: 0;
        }
        .lab-exploracion-vista h3 { font-size: 17px; }
        .lab-exploracion-vista p, .lab-exploracion-pie p {
          font-size: 14px;
          color: var(--apagado);
        }
        .lab-tabla-datos .tabla-l {
          width: 100%;
          min-width: 0;
          max-width: none;
          table-layout: fixed;
        }
        .lab-tabla-datos .tabla-l :is(td, th) {
          overflow-wrap: anywhere;
          padding: 5px 8px;
          text-align: left;
        }
        .lab-tabla-datos .tabla-l th { white-space: normal; }
        .lab-tabla-datos .tabla-l .lab-celda-numero { text-align: right; }
        .lab-tabla-calidad th:first-child { width: 38%; }
        .lab-tabla-limpieza th:nth-child(2) { width: 40%; }
        .lab-tabla-limpieza th:last-child { width: 26%; }
        .lab-exploracion-paginas, .lab-exploracion-pie {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          flex-wrap: wrap;
          font-size: 14px;
        }
        .lab-exploracion-pie {
          justify-content: space-between;
          padding-top: 10px;
          border-top: 1px solid var(--filete);
        }
        .lab-exploracion-pie p { flex: 1 1 260px; }
        .lab-variable {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          font-size: 14px;
          font-weight: 700;
        }
        .lab-variable select { width: min(100%, 260px); }
        .lab-distribucion, .lab-reingreso, .lab-hallazgos {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
          gap: 8px;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .lab-distribucion li, .lab-reingreso li, .lab-hallazgos li {
          min-width: 0;
          padding: 8px 10px;
          border-radius: 8px;
          background: var(--superficie-2);
          overflow-wrap: anywhere;
        }
        .lab-distribucion li > div:first-child, .lab-reingreso li {
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 4px 10px;
        }
        .lab-frecuencia { height: 5px; margin-top: 5px; background: var(--filete); border-radius: 4px; }
        .lab-frecuencia span { display: block; height: 100%; background: var(--acento); border-radius: inherit; }

        .lab-seleccion, .lab-limpieza { display: grid; gap: 12px; padding-top: 12px; }
        .lab-seleccion-cabecera {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px 16px;
          font-size: 14px;
        }
        .lab-seleccion-cabecera input { width: min(100%, 240px); }
        .lab-predictores {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
          gap: 6px;
        }
        .lab-predictores label {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 8px;
          min-height: 36px;
          border: 1px solid var(--filete);
          border-radius: 8px;
          font-size: 14px;
          line-height: 1.35;
          overflow-wrap: anywhere;
          cursor: pointer;
        }
        .lab-predictores label:has(:checked) { background: var(--acento-suave); }
        .lab-predictores label:has(:focus-visible) { outline: 2px solid var(--acento); }
        .lab-predictores label:has(:disabled) { cursor: default; }
        .lab-predictores input { flex: none; margin: 0; accent-color: var(--acento); }

        .lab-exploracion-resumen.lab-limpieza-resumen { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .lab-limpieza-rejilla {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
          gap: 12px;
          align-items: start;
        }
        .lab-columnas-menu { display: flex; flex-wrap: wrap; }
        .lab-motivos { margin: 0; padding: 0; list-style: none; }
        .lab-motivos li + li { border-top: 1px solid var(--filete); }
        .lab-motivos li { padding: 8px 0; }
        .lab-motivos li > div {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          font-size: 14px;
        }
        .lab-motivos strong { font-variant-numeric: tabular-nums; }
        .lab-cuerpo .lab-motivos details {
          border: 0;
          padding: 0;
          margin-top: 4px;
          font-size: 13px;
        }
        .lab-motivos details p { margin-block: 6px; overflow-wrap: anywhere; }
        .lab-motivos summary { color: var(--acento-texto); }

        @media (width <= 950px) {
          .lab-exploracion-rejilla, .lab-limpieza-rejilla { grid-template-columns: minmax(0, 1fr); }
          .lab-exploracion-menu, .lab-exploracion-resumen { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (width <= 480px) {
          .lab-tabla-datos .tabla-l :is(td, th) { font-size: 13px; padding-inline: 3px; }
          .lab-limpieza-resumen > div { padding-inline: 6px; }
        }

        .lab-reparto, .lab-transformacion {
          display: grid;
          gap: 12px;
          padding-top: 12px;
        }
        .lab-reparto-rejilla, .lab-transformacion-rejilla {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr));
          gap: 10px;
        }
        .lab-conjunto, .lab-modelo {
          min-width: 0;
          padding: 10px 12px;
          border: 1px solid var(--filete);
          border-radius: 10px;
          background: var(--superficie-2);
        }
        .lab-slider { display: grid; gap: 6px; }
        .lab-slider > span {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 8px;
          font-size: 14px;
        }
        .lab-slider b {
          font-size: 21px;
          line-height: 1.2;
          font-variant-numeric: tabular-nums;
        }
        .lab-slider input { width: 100%; min-width: 0; margin: 0; cursor: pointer; }
        .lab-conjunto p, .lab-modelo p, .lab-modelo ul {
          margin: 6px 0 0;
          color: var(--apagado);
          font-size: 14px;
        }
        .lab-conjunto p strong { color: var(--tinta); }
        .lab-barra {
          display: flex;
          height: 9px;
          overflow: hidden;
          border-radius: 999px;
        }
        .lab-barra span { flex-shrink: 0; }
        .lab-reparto-acciones { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
        .lab-modelo h3 {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 16px;
        }
        .lab-modelo h3 svg { flex: none; color: var(--acento-texto); }
        .lab-modelo ul { padding-inline-start: 18px; }
        .lab-modelo li + li { margin-top: 4px; }
        .lab-configuracion {
          background: var(--acento-suave);
          border-color: var(--acento);
        }
        .lab-configuracion .lab-variable { margin-top: 8px; }
        .lab-configuracion .lab-variable select { width: auto; min-width: 64px; }

        .preparar {
          display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.85fr);
          gap: 40px; align-items: start; margin-top: 40px;
        }
        .preparar h2 { font-size: 25px; margin-top: 8px; }
        .lab-cuerpo .lab-carga { grid-template-columns: minmax(0, 1fr); justify-items: center; gap: 16px; padding-top: 18px; text-align: center; }
        .lab-carga-intro { width: 100%; }
        .lab-carga-intro h2 { margin-top: 0; }
        .lab-carga-intro .texto-e { margin: 8px auto 0; max-width: 70ch; }
        .lab-cuerpo .lab-zona-csv { width: min(100%, 700px); box-sizing: border-box; display: grid; justify-items: center; gap: 10px; padding: 24px 16px; border: 2px dashed var(--filete-fuerte, var(--filete)); background: var(--superficie-2); transition: border-color .15s, background .15s; }
        .lab-zona-csv.arrastrando { background: var(--acento-suave); border-color: var(--acento); }
        .lab-zona-csv > svg { color: var(--acento-texto); }
        .lab-zona-csv h3 { font-size: 17px; margin: 0; }
        .lab-zona-csv .nota-zona { margin: 0; font-size: 13px; }
        .lab-zona-csv .pastilla { margin: 2px 0; }
        .lab-zona-csv .pastilla:disabled { opacity: .6; cursor: not-allowed; }
        .lab-requisitos-csv, .lab-archivo-csv { overflow-wrap: anywhere; max-width: 100%; }
        .lab-archivo-csv { color: var(--acento-texto); font-size: 14px; }

        .texto-e { margin-top: 12px; font-size: 14.5px; line-height: 1.7; color: var(--apagado); max-width: 62ch; }

        .opciones-p { display: grid; gap: 10px; margin-top: 20px; }
        .opcion-p {
          text-align: left; border: 1px solid var(--filete); border-radius: var(--radius-tarjeta);
          background: transparent; cursor: pointer; padding: 16px 18px;
          font-family: var(--font-sans); display: grid; gap: 6px;
          transition: border-color .2s ease;
        }
        .opcion-p:hover { border-color: var(--borde-suave); }
        .opcion-p.activa { border-color: var(--filete-fuerte); background: var(--superficie); }
        .opcion-p strong { font-size: 14.5px; font-weight: 600; color: var(--tinta); }
        .opcion-p span { font-size: 12.5px; line-height: 1.55; color: var(--apagado); }

        .zona-e {
          border: 1px dashed var(--borde-suave); border-radius: var(--radius-tarjeta);
          padding: 32px; text-align: center;
        }
        .zona-e > p:first-child { font-size: 15px; }
        .nota-zona { margin-top: 10px; font-size: 12px; line-height: 1.6; color: var(--apagado); }
        .nota-zona code {
          font-family: ui-monospace, monospace; font-size: 11.5px;
          background: var(--superficie-2); padding: 1px 5px; border-radius: 4px;
        }
        .enlace-e:disabled { opacity: .6; cursor: default; }
        .enlace-e {
          background: none; border: 0; padding: 0; cursor: pointer; color: var(--tinta);
          font-family: var(--font-sans); font-size: 15px;
          text-decoration: underline; text-underline-offset: 3px;
        }

        .aviso-e {
          margin-top: 22px; padding: 16px 20px; border-radius: var(--radius-entrada);
          background: var(--superficie); font-size: 13.5px; line-height: 1.7;
          color: var(--apagado); max-width: 76ch;
        }
        .error-e { margin-top: 20px; font-size: 14px; line-height: 1.7; color: var(--color-dato-4); max-width: 72ch; }

        .pista { margin-top: 36px; border-top: 1px solid var(--filete); }
        .fase-e {
          display: grid; grid-template-columns: 34px minmax(0, 1fr) 130px 64px;
          gap: 14px; align-items: baseline;
          padding-block: 14px; border-bottom: 1px solid var(--filete);
          opacity: .45; transition: opacity .5s ease;
        }
        .fase-e.lista { opacity: 1; }
        .fase-n {
          font-family: var(--font-nunito); font-size: 17px; color: var(--apagado);
          font-variant-numeric: tabular-nums lining-nums;
        }
        .fase-t { font-size: 14.5px; }
        .fase-t em {
          display: block; font-style: normal; font-size: 12px;
          color: var(--apagado); margin-top: 4px; line-height: 1.5;
        }
        .fase-c {
          text-align: right; font-family: var(--font-nunito); font-weight: 900;
          font-size: 21px; letter-spacing: -0.02em;
          font-variant-numeric: tabular-nums lining-nums;
        }
        .fase-s { text-align: right; font-size: 11.5px; color: var(--apagado); font-variant-numeric: tabular-nums lining-nums; }

        .leccion {
          margin-top: 28px; background: var(--superficie);
          border-radius: var(--radius-tarjeta); padding: 30px;
        }
        .leccion h3 { font-size: 24px; margin-top: 8px; max-width: 26ch; }
        .cifras-l { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 24px; margin-top: 22px; }
        .cifra-l-v {
          font-family: var(--font-nunito); font-weight: 900; font-size: 34px;
          letter-spacing: -0.02em; color: var(--tinta-fuerte);
          font-variant-numeric: tabular-nums lining-nums;
        }
        .cifras-l p { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--apagado); }
        .texto-l { margin-top: 22px; font-size: 14.5px; line-height: 1.75; color: var(--apagado); max-width: 70ch; }

        .tabla-envoltura { overflow-x: auto; margin-top: 20px; }
        .tabla-l { width: 100%; border-collapse: collapse; min-width: 420px; max-width: 540px; }
        .tabla-l th {
          text-align: right; font-size: 10.5px; font-weight: 500; letter-spacing: .12em;
          text-transform: uppercase; color: var(--apagado);
          padding: 0 0 10px 14px; border-bottom: 1px solid var(--filete);
        }
        .tabla-l td {
          padding: 10px 0 10px 14px; border-bottom: 1px solid var(--filete);
          font-size: 13.5px; text-align: right;
          font-variant-numeric: tabular-nums lining-nums;
        }

        .cierre-e {
          margin-top: 32px; border: 1px solid var(--filete-fuerte);
          border-radius: var(--radius-tarjeta); padding: 30px;
        }
        .duelo-e { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 28px; margin-top: 18px; }
        .duelo-v {
          font-family: var(--font-nunito); font-weight: 900; font-size: 40px;
          letter-spacing: -0.02em; color: var(--tinta-fuerte);
          font-variant-numeric: tabular-nums lining-nums;
        }
        .duelo-e p { margin-top: 6px; font-size: 12.5px; color: var(--apagado); }

        @media (width < 1000px) {
          .preparar { grid-template-columns: 1fr; gap: 28px; }
          .fase-e { grid-template-columns: 30px minmax(0, 1fr) 90px; }
          .fase-s { display: none; }
        }
      `}</style>
    </div>
  )
}
