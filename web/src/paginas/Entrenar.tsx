import { useRef, useState, type ReactNode } from 'react'
import { Encabezado } from '../componentes/Encabezado'
import { TextoRevelado } from '../componentes/core/TextoRevelado'
import { numero } from '../lib/formato'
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
  const objetivo = nombres.includes('readmitted') ? nombres.indexOf('readmitted') : nombres.indexOf('y')
  const asociaciones = perfiles.filter(p=>!['Identificador','Objetivo'].includes(p.tipo)).map(p=>{
    const j=nombres.indexOf(p.nombre)
    const grupos=new Map<string,{n:number,pos:number}>()
    if(objetivo>=0) for(const f of filas){
      const y=f[objetivo].trim(), v=f[j].trim()
      if(ausente(v)||!(nombres[objetivo]==='y'?['0','1']:['NO','>30','<30']).includes(y))continue
      const g=grupos.get(v)??{n:0,pos:0};g.n++;g.pos+=Number(y==='1'||y==='<30');grupos.set(v,g)
    }
    return {nombre:p.nombre,grupos:[...grupos.entries()].filter(([,g])=>g.n>=20).sort((a,b)=>b[1].n-a[1].n).slice(0,12)}
  })
  return {asociaciones,total:filas.length, duplicados:filas.length-new Set(filas.map(f=>JSON.stringify(f))).size, perfiles}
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
  const [reparto, setReparto] = useState([70,15,15])
  const [abierta, setAbierta] = useState<number | null>(1)
  const alternar = (n:number)=>setAbierta(prev=>prev===n?null:n)
  const [busqueda, setBusqueda] = useState(2)
  const [resultado, setResultado] = useState<{elegido:string;justificacion:string;comparacion:Record<string,unknown>[];busqueda:Record<string,unknown>[];particiones:Record<string,unknown>[]} | null>(null)
  const [exportacion, setExportacion] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [perfil, setPerfil] = useState<ReturnType<typeof explorarCSV> | null>(null)
  const [columna, setColumna] = useState('')
  const [analizando, setAnalizando] = useState(false)
  async function cargar(f: File) {
    setArchivo(null); setPerfil(null); setPreparacion(null); setAuditoria(null); setResultado(null); setExportacion(""); setError(null); setAnalizando(true)
    setFases([]); setLecciones([]); setAvisos([]); setCierre(null)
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
    finally { setAnalizando(false) }
  }
  const actual = perfil?.perfiles.find(v=>v.nombre===columna)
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
            recibido = true; setResultado(evento as unknown as NonNullable<typeof resultado>); setAbierta(8)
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
          <div className="lab-flujo"><TarjetaFase titulo="01 · Carga del dataset" resumen={archivo?archivo.name:"Seleccionar CSV original"} abierta={abierta===1} onAbrir={()=>alternar(1)}><section className="preparar">
            <div><p className="antetitulo">01 · Carga</p><h2>Dataset original</h2><p className="texto-e">Explore primero el archivo. La partición siempre agrupa por paciente para evitar fuga de información.</p></div>
            <div className="zona-e">
              <p>
                Seleccione el CSV:{' '}
                <button type="button" className="enlace-e" onClick={() => entrada.current?.click()}>
                  búsquelo
                </button>
              </p>
              <p className="nota-zona">
                Tiene que traer la columna <code>readmitted</code> o <code>y</code>: sin saber
                quién reingresó no hay nada que aprender. Hasta 20 MB.
              </p>
              <input
                ref={entrada}
                type="file"
                accept=".csv,text/csv"
                hidden
                disabled={corriendo || analizando}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void cargar(f)
                  e.target.value = ''
                }}
              />
              {corriendo && <p className="antetitulo" style={{ marginTop: 14 }}>Entrenando</p>}
            </div>
          </section></TarjetaFase>

          {analizando && <p role="status">Analizando el CSV…</p>}
          {perfil && archivo && <><TarjetaFase titulo="02 · Análisis exploratorio" resumen={numero(perfil.total,0)+" registros · "+perfil.perfiles.length+" columnas"} abierta={abierta===2} onAbrir={()=>alternar(2)}>
            <p className="antetitulo">Fase previa al entrenamiento</p>
            <h3>Análisis exploratorio del dataset original</h3>
            <p>{archivo.name} · {numero(perfil.total,0)} registros · {perfil.perfiles.length} columnas · {perfil.duplicados} duplicados exactos.</p>
            <p className="texto-e">El archivo permanece intacto. Los hallazgos son descriptivos; confirme cualquier selección de predictores únicamente con entrenamiento.</p>
            <details><summary>Calidad y tipos de variables</summary>
              <div className="tabla-envoltura"><table className="tabla-l"><thead><tr><th>Variable</th><th>Tipo</th><th>Ausentes</th><th>Distintos</th></tr></thead><tbody>
              {perfil.perfiles.map(p=><tr key={p.nombre}><td>{p.nombre}</td><td>{p.tipo}</td><td>{numero(100*p.faltantes/perfil.total,1)}%</td><td>{p.distintos}</td></tr>)}
              </tbody></table></div>
            </details>
            <details><summary>Estadística descriptiva y distribución</summary>
              <label>Variable <select value={columna} onChange={e=>setColumna(e.target.value)}>{perfil.perfiles.map(p=><option key={p.nombre}>{p.nombre}</option>)}</select></label>
              {actual && <><p className="texto-e">{actual.resumen}</p>
                {actual.frecuencias.map(([v,n])=><div key={v} style={{marginBlock:8}}><span>{v}: {n} ({numero(100*n/(perfil.total-actual.faltantes),1)}%)</span><div style={{height:8,background:'var(--superficie-2)'}}><div style={{height:8,width:(100*n/(perfil.total-actual.faltantes))+'%',background:'var(--tinta)'}} /></div></div>)}
                {actual.tipo==='Objetivo' && <p>Revise el desbalance: la clase mayoritaria puede producir una exactitud engañosa. Compare recall y precisión.</p>}
              </>}
            </details>
            <details><summary>Relación con reingreso antes de 30 días</summary>
              <p>Frecuencia observada por valor, con al menos 20 registros por grupo. Se muestran hasta 12 grupos frecuentes; asociación descriptiva, no causalidad.</p>
              {perfil.asociaciones.find(p=>p.nombre===columna)?.grupos.map(([v,g])=><p key={v}>{v}: {numero(100*g.pos/g.n,1)}% ({g.pos}/{g.n})</p>)}
              {!perfil.asociaciones.find(p=>p.nombre===columna)?.grupos.length && <p>No hay grupos suficientes para esta variable.</p>}
            </details>
            <details><summary>Hallazgos y recomendaciones</summary>
              {perfil.perfiles.filter(p=>p.faltantes/perfil.total>=.3).map(p=><p key={p.nombre}>{p.nombre}: {numero(100*p.faltantes/perfil.total,1)}% ausente. Revisar exclusión o imputación; no se elimina automáticamente.</p>)}
              {perfil.perfiles.filter(p=>p.tipo==='Identificador').map(p=><p key={p.nombre}>{p.nombre}: {p.distintos} identificadores distintos. Excluir como predictor; revisar agrupación por paciente.</p>)}
              {perfil.duplicados>0 && <p>Revisar los duplicados exactos antes de depurar.</p>}
            </details>
            <button type="button" className="opcion-p" onClick={()=>setAbierta(3)}>Continuar a selección</button></TarjetaFase><TarjetaFase titulo="03 · Selección de características" resumen={seleccion.length+" predictores seleccionados"} abierta={abierta===3} onAbrir={()=>alternar(3)}>
            <p>Solo se muestran predictores presentes en el CSV y admitidos por el servidor. Las variables no seleccionadas se detallan en limpieza.</p>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:8,maxHeight:240,overflowY:'auto'}}>
            {perfil.perfiles.filter(p=>preparacion?.permitidas.includes(p.nombre)).map(p=><label key={p.nombre}><input type="checkbox" disabled={corriendo} checked={seleccion.includes(p.nombre)} onChange={e=>setSeleccion(prev=>e.target.checked?[...prev,p.nombre]:prev.filter(c=>c!==p.nombre))}/> {p.nombre}</label>)}
            </div>
            <button type="button" className="opcion-p" onClick={()=>setAbierta(4)}>Continuar a limpieza</button></TarjetaFase><TarjetaFase titulo="04 · Limpieza" resumen={auditoria?numero(auditoria.originales-auditoria.conservados,0)+" registros excluidos · "+seleccion.length+" predictores":"Reglas del protocolo"} abierta={abierta===4} onAbrir={()=>alternar(4)}><p>Se eliminan duplicados exactos, registros sin paciente o desenlace y egresos excluidos por el protocolo. Los valores ausentes se normalizan; la imputación se ajusta con entrenamiento.</p>
            {auditoria && <><div className="lab-cuentas"><div><small>Originales</small><strong>{numero(auditoria.originales,0)}</strong></div><div><small>Excluidos</small><strong>{numero(auditoria.originales-auditoria.conservados,0)}</strong></div><div><small>Conservados</small><strong>{numero(auditoria.conservados,0)}</strong></div></div>
              <details open><summary>Registros excluidos por motivo</summary>
              {auditoria.auditoria.map(a=><div key={a.motivo} style={{marginBlock:8}}><strong>{a.motivo}: {numero(a.cantidad,0)}</strong>{a.cantidad>0?<><p>Registros del CSV (sin contar encabezado): {a.registros.slice(0,30).join(', ')}{a.cantidad>30?'…':''}</p><button type="button" className="opcion-p" onClick={()=>{const url=URL.createObjectURL(new Blob(['registro\\n'+a.registros.join('\\n')],{type:'text/csv'}));const link=document.createElement('a');link.href=url;link.download='registros-excluidos.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Descargar lista completa</button></>:<p>No se encontraron registros.</p>}</div>)}
              </details></>}
            <details open><summary>Columnas excluidas del entrenamiento ({perfil.perfiles.length-seleccion.length})</summary><div className="tabla-envoltura"><table className="tabla-l"><thead><tr><th>Columna</th><th>Motivo</th><th>Ausentes originales</th></tr></thead><tbody>{perfil.perfiles.filter(p=>!seleccion.includes(p.nombre)).map(p=><tr key={p.nombre}><td>{p.nombre}</td><td>{p.tipo==='Objetivo'?'Etiqueta, no predictor':p.nombre==='patient_nbr'?'Se conserva para agrupar pacientes':p.nombre==='encounter_id'?'Identificador de hospitalización':!preparacion?.permitidas.includes(p.nombre)?'No admitida por el modelo':p.distintos<=1?'Constante o vacía':p.faltantes/perfil.total>=.3?'Alta proporción de ausentes (30% o más)':'No seleccionada'}</td><td>{numero(p.faltantes,0)}</td></tr>)}</tbody></table></div></details>
            <details><summary>Columnas conservadas y tratamiento de ausentes ({seleccion.length})</summary><div className="tabla-envoltura"><table className="tabla-l"><thead><tr><th>Columna</th><th>Ausentes tras depuración</th><th>Tratamiento</th></tr></thead><tbody>{seleccion.map(c=><tr key={c}><td>{c}</td><td>{numero(preparacion?.ausentes[c]??0,0)}</td><td>{preparacion?.numericas.includes(c)?'MLP: mediana; GB: admite ausentes':'Categoría Ausente'}</td></tr>)}</tbody></table></div></details>
            <button type="button" className="opcion-p" onClick={()=>setAbierta(5)}>Continuar a partición</button></TarjetaFase><TarjetaFase titulo="05 · Distribución del dataset" resumen={reparto.join(" / ")+" % · Total 100 %"} abierta={abierta===5} onAbrir={()=>alternar(5)}><p>Porcentajes solicitados; los tamaños reales pueden variar por agrupación de pacientes.</p>
<div className="lab-reparto">
{['Entrenamiento','Validación','Prueba'].map((n,i)=><label key={n} className="lab-slider"><span>{n} <strong>{reparto[i]}%</strong></span><input type="range" min={5} max={90} step={1} disabled={corriendo} value={reparto[i]} style={{accentColor:['#2563eb','#0d9488','#d97706'][i]}} onChange={e=>setReparto(prev=>ajustarReparto(prev,i,Number(e.target.value)))}/></label>)}
<div className="lab-barra">{reparto.map((v,i)=><span key={i} style={{width:v+'%',background:['#2563eb','#0d9488','#d97706'][i]}}>{v}%</span>)}</div>
<div className="lab-cuentas">{['Entrenamiento','Validación','Prueba'].map((n,i)=><div key={n}><small>{n}</small><strong>{numero(i===2?perfil.total-Math.round(perfil.total*reparto[0]/100)-Math.round(perfil.total*reparto[1]/100):Math.round(perfil.total*reparto[i]/100),0)}</strong></div>)}</div>
<p>Estimaciones antes de limpieza y agrupación. Total: 100%. Mínimo por conjunto: 5%.</p><button type="button" className="opcion-p" disabled={corriendo} onClick={()=>setReparto([70,15,15])}>Restablecer 70 / 15 / 15</button></div>
<button type="button" className="opcion-p" onClick={()=>setAbierta(6)}>Continuar a configuración</button></TarjetaFase>
            <TarjetaFase titulo="06–08 · Transformación y entrenamiento" resumen={busqueda+" configuraciones por modelo · GB y MLP"} abierta={abierta===6} onAbrir={()=>alternar(6)}><p>GB: codificación ordinal; MLP: imputación, escalado y one-hot. Se ajustan solo con entrenamiento. La búsqueda compara configuraciones en validación.</p>
            <label>Configuraciones por modelo <select disabled={corriendo} value={busqueda} onChange={e=>setBusqueda(Number(e.target.value))}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label>
            <button type="button" className="opcion-p" disabled={corriendo || !preparacion || !seleccion.length || reparto.some(v=>v<5||!Number.isInteger(v)) || reparto.reduce((a,b)=>a+b,0)!==100 || !perfil.perfiles.some(p=>p.tipo==='Objetivo')} onClick={()=>void entrenar(archivo)}>Limpiar, dividir y entrenar GB y MLP</button>
          </TarjetaFase></>}
          </div>
          {avisos.map((a, i) => (
            <p key={i} className="aviso-e">
              {a}
            </p>
          ))}
          {error && <p className="error-e">{error}</p>}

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

          {resultado && <TarjetaFase titulo="09–11 · Evaluación y exportación" resumen={resultado.elegido} abierta={abierta===8} onAbrir={()=>alternar(8)}><p>{resultado.justificacion}</p><p>AP resume precisión y recall; ROC-AUC mide discriminación; F1 equilibra precisión y recall. La prueba no decide el ganador. Las métricas no certifican utilidad clínica.</p>
          {([['Particiones reales',resultado.particiones],['Búsqueda de hiperparámetros',resultado.busqueda],['Comparación final',resultado.comparacion]] as const).map(([titulo,filas])=><details key={titulo}><summary>{titulo}</summary><div className="tabla-envoltura"><table className="tabla-l"><thead><tr>{Object.keys(filas[0]??{}).map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{filas.map((f,i)=><tr key={i}>{Object.entries(f).map(([k,v])=><td key={k}>{typeof v==='number'?numero(v,4):String(v)}</td>)}</tr>)}</tbody></table></div></details>)}
          <h3>11 · Exportación experimental</h3><p>No reemplaza el modelo oficial. Solo cargue archivos joblib de origen confiable.</p>
          {exportacion && <button className="opcion-p" onClick={()=>{const bytes=Uint8Array.from(atob(exportacion),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download='reingresaia-experimental.joblib';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Descargar modelo y preprocesamiento</button>}
          </TarjetaFase>}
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
.lab-flujo{display:grid;gap:8px;margin-top:18px}.lab-fase{margin-block:8px;overflow:hidden}.lab-cabecera{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;text-align:left;padding:14px 18px;border:0;background:transparent;color:var(--tinta);font:inherit;cursor:pointer}.lab-cabecera strong,.lab-cabecera small{display:block}.lab-cabecera small{color:var(--apagado);margin-top:4px}.lab-cabecera:focus-visible{outline:2px solid currentColor;outline-offset:-3px}.lab-cuerpo{padding:0 18px 18px}.lab-cuerpo[hidden]{display:none}.lab-cuerpo .preparar{margin-top:0;gap:16px}.lab-cuerpo .zona-e{padding:16px}.lab-cuerpo .opcion-p{margin-top:10px}.lab-cuerpo details{border:1px solid var(--filete);border-radius:8px;padding:10px;margin-top:8px}.lab-cuerpo summary{cursor:pointer;font-weight:600}.lab-cuerpo .tabla-envoltura{max-height:280px;overflow:auto}.lab-reparto{display:grid;gap:12px;max-width:760px;margin-top:12px}.lab-slider{display:grid;gap:6px}.lab-slider span{display:flex;justify-content:space-between}.lab-slider input{width:100%;cursor:pointer}.lab-barra{display:flex;height:30px;border-radius:8px;overflow:hidden}.lab-barra span{display:grid;place-items:center;color:white;font-size:12px;font-weight:700;min-width:0;overflow:hidden}.lab-cuentas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.lab-cuentas div{padding:10px;background:var(--superficie-2);border-radius:8px}.lab-cuentas small,.lab-cuentas strong{display:block}.lab-cuentas strong{font-size:20px}

        .preparar {
          display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.85fr);
          gap: 40px; align-items: start; margin-top: 40px;
        }
        .preparar h2 { font-size: 25px; margin-top: 8px; }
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
