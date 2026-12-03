import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Encabezado } from '../componentes/Encabezado'
import { ErrorApi, api } from '../lib/api'
import { porcentaje } from '../lib/formato'
import { type Agenda, ESTADOS, type Estado, type ListaSeguimiento,
  NOMBRE_ESTADO, type PacienteSeguido, fechaCorta, moverSemana } from '../lib/tiposSeguimiento'

interface Contacto {
  id: number
  creado: string
  registrado_por: string
  resultado: 'contactado' | 'sin_respuesta' | 'reprogramar'
  observaciones: string
  fecha_proxima: string
}
const RESULTADOS = {
  contactado: 'Contacto realizado',
  sin_respuesta: 'No respondió',
  reprogramar: 'Reprogramado',
} as const

/** Área asistencial: pacientes, fichas y agenda, sin métricas de entrenamiento. */
export function Seguimiento({
  vistaInicial = 'lista',
  soloVista = true,
}: {
  vistaInicial?: 'lista' | 'agenda'
  soloVista?: boolean
}) {
  const [vista, setVista] = useState<'lista' | 'agenda'>(vistaInicial)
  const [lista, setLista] = useState<ListaSeguimiento | null>(null)
  const [agenda, setAgenda] = useState<Agenda | null>(null)
  const [lunes, setLunes] = useState('')
  const [filtro, setFiltro] = useState<Estado | ''>('')
  const [busqueda, setBusqueda] = useState('')
  const [busquedaAgenda,setBusquedaAgenda] = useState('')
  const dialogo = useRef<HTMLDialogElement>(null)
  const solicitudAgenda = useRef(0)
  const solicitudLista = useRef(0)
  const [ficha, setFicha] = useState<PacienteSeguido | null>(null)
  const [seleccionado, setSeleccionado] = useState<number | null>(null)
  const [contactos, setContactos] = useState<Contacto[]>([])
  const [resultadoContacto, setResultadoContacto] = useState<keyof typeof RESULTADOS>('contactado')
  const [observaciones, setObservaciones] = useState('')
  const [proximaFecha, setProximaFecha] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cargarLista = useCallback(async () => {
    const solicitud = ++solicitudLista.current
    try {
      const p = new URLSearchParams()
      if (filtro) p.set('estado', filtro)
      if (busqueda.trim()) p.set('q', busqueda.trim())
      const nueva = await api.obtener<ListaSeguimiento>(`/seguimiento?${p}`)
      if(solicitud !== solicitudLista.current) return
      setLista(nueva)
      setFicha(prev=>prev ? nueva.pacientes.find(p=>p.id===prev.id) ?? prev : null)
      setError(null)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo cargar la lista.')
    }
  }, [filtro, busqueda])

  const cargarAgenda = useCallback(async (semana: string) => {
    const solicitud = ++solicitudAgenda.current
    try {
      const d = await api.obtener<Agenda>(`/seguimiento/agenda?${new URLSearchParams({lunes:semana,q:busquedaAgenda.trim()})}`)
      if(solicitud !== solicitudAgenda.current) return
      setAgenda(d)
      setLunes(d.lunes)
      setFicha(prev=>prev ? [...d.dias.flatMap(dia=>dia.pacientes),...d.sin_agendar].find(p=>p.id===prev.id) ?? prev : null)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo cargar la agenda.')
    }
  }, [busquedaAgenda])

  useEffect(() => {
    const t = setTimeout(cargarLista, busqueda ? 280 : 0)
    return () => {clearTimeout(t);solicitudLista.current++}
  }, [cargarLista, busqueda])

  useEffect(() => {
    if (vista === 'agenda') { const t=setTimeout(()=>void cargarAgenda(lunes),busquedaAgenda?280:0); return ()=>{clearTimeout(t);solicitudAgenda.current++} }
  }, [vista, lunes, cargarAgenda, busquedaAgenda])

  const paciente = lista?.pacientes.find(p => p.id === seleccionado) ?? ficha
  function abrirFicha(p:PacienteSeguido) {
    setFicha(p); setContactos([]); setObservaciones(''); setProximaFecha(''); setResultadoContacto('contactado'); setSeleccionado(p.id); setError(null)
  }
  function cerrarFicha() {
    if (guardando) return
    setSeleccionado(null); setFicha(null); setContactos([])
  }
  useEffect(()=>{
    const d=dialogo.current
    if(seleccionado!==null && d && !d.open) d.showModal()
    if(seleccionado===null && d?.open) d.close()
  },[seleccionado])
  useEffect(() => {
    if (seleccionado === null) return
    let vigente = true
    api.obtener<{ contactos: Contacto[] }>(`/seguimiento/${seleccionado}/contactos`)
      .then(r => { if (vigente) setContactos(r.contactos) })
      .catch(() => { if (vigente) setContactos([]) })
    return () => { vigente = false }
  }, [seleccionado])

  async function cambiar(id: number, cambio: Record<string, string>) {
    try {
      const actualizado = await api.parchar<PacienteSeguido>(`/seguimiento/${id}`, cambio)
      if(actualizado?.id===id) setFicha(prev=>prev?.id===id?actualizado:prev)
      await cargarLista()
      if (vista === 'agenda') await cargarAgenda(lunes)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo guardar el cambio.')
    }
  }

  async function registrarContacto(evento: React.FormEvent) {
    evento.preventDefault()
    if (seleccionado === null || guardando) return
    setGuardando(true)
    try {
      await api.enviar(`/seguimiento/${seleccionado}/contactos`, {
        resultado: resultadoContacto,
        observaciones, fecha_proxima: proximaFecha,
      })
      const r = await api.obtener<{ contactos: Contacto[] }>(
        `/seguimiento/${seleccionado}/contactos`
      )
      setContactos(r.contactos)
      setObservaciones('')
      setProximaFecha('')
      setError(null)
      await cargarLista()
      if (vista === 'agenda') await cargarAgenda(lunes)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo registrar el contacto.')
    } finally {
      setGuardando(false)
    }
  }

  async function quitar(p: PacienteSeguido) {
    if (!confirm(`¿Eliminar a ${p.nombre} y su historial de seguimiento? Esta acción no se puede deshacer.`)) return
    try {
      await api.borrar(`/seguimiento/${p.id}`)
      setSeleccionado(null)
      setFicha(null)
      setContactos([])
      if (vista === "agenda") await cargarAgenda(lunes)
      await cargarLista()
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo eliminar.')
    }
  }

  const hoy = new Date().toISOString().slice(0, 10)
  const mostrarLista = !soloVista || vistaInicial === 'lista'
  const mostrarAgenda = !soloVista || vistaInicial === 'agenda'

  return <div>
    <Encabezado antetitulo="Atención diaria"
      titulo={vistaInicial === 'agenda' ? 'Agenda de llamadas' : 'Pacientes'}>
      <p>{vistaInicial === 'agenda'
        ? 'Organice sus contactos y consulte los pacientes que aún no tienen fecha.'
        : 'Consulte pacientes registrados, ordenados por riesgo, y documente cada contacto.'}</p>
    </Encabezado>
    {vistaInicial !== 'agenda' && (
      <div className="registro-manual-acceso" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 18 }}>
        <Link to="../estimar" className="pastilla pastilla-rellena pastilla-sm">+ Registrar un paciente manualmente</Link>
        <span className="tarjeta-sub">
          Complete los datos clínicos, calcule el riesgo y pulse «Registrar para seguimiento».
        </span>
      </div>
    )}

    {!soloVista && <div className="conmutador" style={{ marginBottom: 16 }}>
      <button className={vista === 'lista' ? 'activo' : ''} onClick={() => setVista('lista')}>Pacientes</button>
      <button className={vista === 'agenda' ? 'activo' : ''} onClick={() => setVista('agenda')}>Agenda</button>
    </div>}

    {error && <p className="aviso-error" role="alert">{error}</p>}

    {mostrarLista && (soloVista ? vistaInicial === 'lista' : vista === 'lista') && <>
      <div className="tira" style={{ marginBottom: 16 }}>
        <div><p className="tira-etiqueta">Registrados</p><p className="tira-cifra">{lista?.total ?? '—'}</p></div>
        <div><p className="tira-etiqueta">Pendientes</p><p className="tira-cifra">{lista?.cuentas.pendiente ?? '—'}</p></div>
        <div><p className="tira-etiqueta">Agendados</p><p className="tira-cifra">{lista?.cuentas.agendado ?? '—'}</p></div>
        <div><p className="tira-etiqueta">Contactados</p><p className="tira-cifra">{lista?.cuentas.contactado ?? '—'}</p></div>
      </div>
      <div className="seguimiento-lista">
        <section className="tarjeta">
          <div className="cabeza-tarjeta"><div>
            <h2 className="tarjeta-titulo">Lista priorizada de seguimiento</h2>
            <p className="tarjeta-sub">Pacientes registrados, no la cohorte histórica de prueba.</p>
          </div></div>
          <div className="barra-filtros">
            <input value={busqueda} placeholder="Buscar nombre o documento"
              aria-label="Buscar paciente" onChange={e => setBusqueda(e.target.value)} />
            <select aria-label="Filtrar por estado" value={filtro}
              onChange={e => setFiltro(e.target.value as Estado | '')}>
              <option value="">Todos los estados</option>
              {ESTADOS.map(e => <option key={e} value={e}>{NOMBRE_ESTADO[e]}</option>)}
            </select>
          </div>
          {lista?.pacientes.length === 0
            ? <p className="vacio">No hay pacientes con ese filtro. <Link to="../estimar">Estimar un paciente</Link></p>
            : <div className="tabla-ancha"><table>
              <thead><tr><th>Paciente</th><th>Riesgo</th><th>Alta</th><th>Estado</th><th>Detalle</th></tr></thead>
              <tbody>{lista?.pacientes.map(p => <tr key={p.id} className={p.id === seleccionado ? 'elegida' : ''}>
                <td><b className="celda-nombre">{p.nombre}</b>
                  <small className="celda-sub">{p.resumen}</small></td>
                <td><b className={p.alerta ? 'riesgo-alto' : 'riesgo-bajo'}>{porcentaje(p.probabilidad)}</b></td>
                <td>{p.fecha_alta ? fechaCorta(p.fecha_alta) : '—'}</td>
                <td>{NOMBRE_ESTADO[p.estado]}</td>
                <td><button className="pastilla pastilla-contorno pastilla-sm"
                  aria-label={`Ver ficha de ${p.nombre}`} type="button"
                  onClick={() => abrirFicha(p)}>Ver ficha</button></td>
              </tr>)}</tbody>
            </table></div>}
        </section>
      </div>
    </>}
    <dialog ref={dialogo} className="ficha-modal" aria-labelledby="ficha-titulo" onCancel={e=>{e.preventDefault();cerrarFicha()}}>
      {paciente ? (
        <div className="ficha-modal-contenido">
          <header className="ficha-modal-cabecera">
            <div>
              <p className="antetitulo">Ficha de paciente</p>
              <h2 id="ficha-titulo" className="tarjeta-titulo">{paciente.nombre}</h2>
            </div>
            <button type="button" disabled={guardando} className="pastilla pastilla-contorno pastilla-sm" onClick={cerrarFicha}>Cerrar ✕</button>
          </header>
          <div className="ficha-modal-cuerpo">
            {error && <p role="alert" className="aviso-error">{error}</p>}
            <p className="tarjeta-sub">{paciente.resumen}</p>
            <p style={{ marginTop: 14 }}><b>Riesgo estimado:</b> {porcentaje(paciente.probabilidad)}</p>
            <p><b>Teléfono:</b> {paciente.telefono || 'No registrado'}</p>
            <p><b>Documento:</b> {paciente.documento || 'No registrado'}</p>
            <p><b>Fecha de alta:</b> {paciente.fecha_alta ? fechaCorta(paciente.fecha_alta) : 'No registrada'}</p>
            <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
              <div>
                <b>Estado:</b> {NOMBRE_ESTADO[paciente.estado]}
                <p className="tarjeta-sub">El estado de contacto se actualiza al guardar una llamada.</p>
                <button type="button" className="pastilla pastilla-contorno pastilla-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => cambiar(paciente.id, {
                    estado: paciente.estado === 'cerrado' ? 'pendiente' : 'cerrado',
                  })}>
                  {paciente.estado === 'cerrado' ? 'Reabrir seguimiento' : 'Cerrar seguimiento'}
                </button>
              </div>
              <label className="campo-registro"><span>Próxima llamada</span>
                <input type="date" key={`fecha-${paciente.id}-${paciente.fecha_agendada}`}
                  defaultValue={paciente.fecha_agendada} min={hoy}
                  onBlur={e => { if (e.target.value !== paciente.fecha_agendada)
                    cambiar(paciente.id, { fecha_agendada: e.target.value }) }} />
              </label>
              <label className="campo-registro"><span>Observaciones generales</span>
                <textarea rows={3} key={`notas-${paciente.id}-${paciente.notas}`}
                  defaultValue={paciente.notas} placeholder="Observaciones actuales"
                  onBlur={e => { if (e.target.value !== paciente.notas)
                    cambiar(paciente.id, { notas: e.target.value }) }} />
              </label>
            </div>
            <form onSubmit={registrarContacto} style={{ marginTop: 20, display: 'grid', gap: 10 }}>
              <h3 className="tarjeta-titulo">Registrar contacto</h3>
              <label className="campo-registro"><span>Resultado de la llamada</span>
                <select value={resultadoContacto} onChange={e => setResultadoContacto(e.target.value as keyof typeof RESULTADOS)}>
                  {Object.entries(RESULTADOS).map(([clave, etiqueta]) =>
                    <option key={clave} value={clave}>{etiqueta}</option>)}
                </select>
              </label>
              <label className="campo-registro"><span>Observaciones del contacto</span>
                <textarea rows={3} value={observaciones} onChange={e => setObservaciones(e.target.value)}
                  placeholder="Qué ocurrió durante el contacto" maxLength={2000} />
              </label>
              <label className="campo-registro"><span>Próxima llamada (opcional, salvo reprogramar)</span>
                <input type="date" min={hoy} value={proximaFecha} onChange={e => setProximaFecha(e.target.value)} />
              </label>
              <button type="submit" disabled={guardando} className="pastilla pastilla-rellena pastilla-sm">
                {guardando ? 'Guardando…' : 'Guardar contacto'}
              </button>
            </form>
            <details style={{ marginTop: 18 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Historial de contactos ({contactos.length})</summary>
              <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                {contactos.length === 0 && <p className="tarjeta-sub">Aún no se han registrado llamadas.</p>}
                {contactos.map(c => <div key={c.id} style={{
                  padding: 10, border: '1px solid var(--filete)', borderRadius: 9,
                }}>
                  <b>{RESULTADOS[c.resultado]}</b>
                  <small className="celda-sub">{c.creado.replace('T', ' ')} · {c.registrado_por}</small>
                  {c.observaciones && <p>{c.observaciones}</p>}
                  {c.fecha_proxima && <small className="celda-sub">Próximo contacto: {fechaCorta(c.fecha_proxima)}</small>}
                </div>)}
              </div>
            </details>
            <button className="pastilla pastilla-contorno pastilla-sm" type="button"
              style={{ marginTop: 16 }} onClick={() => quitar(paciente)}>
              Eliminar registro
            </button>
          </div>
        </div>
      ) : null}
    </dialog>

    {mostrarAgenda && (soloVista ? vistaInicial === 'agenda' : vista === 'agenda') && <div>
      <div className="tarjeta tarjeta-pad agenda-buscar"><label htmlFor="buscar-agenda"><b>Buscar pacientes en la agenda</b></label><div className="barra-filtros"><input id="buscar-agenda" value={busquedaAgenda} placeholder="Buscar nombre o documento" onChange={e=>setBusquedaAgenda(e.target.value)} />{busquedaAgenda && <button type="button" className="pastilla pastilla-contorno pastilla-sm" onClick={()=>setBusquedaAgenda("")}>Limpiar búsqueda</button>}</div><p className="tarjeta-sub">Busca en la semana seleccionada y en todos los pendientes sin fecha.</p></div>
      <div className="semana-barra">
        <button type="button" className="pastilla pastilla-contorno pastilla-sm"
          onClick={() => setLunes(moverSemana(agenda?.lunes || lunes || hoy, -1))}>Semana anterior</button>
        <b>{agenda ? `Semana del ${fechaCorta(agenda.lunes)}` : 'Cargando agenda'}</b>
        <button type="button" className="pastilla pastilla-contorno pastilla-sm"
          onClick={() => setLunes(moverSemana(agenda?.lunes || lunes || hoy, 1))}>Semana siguiente</button>
      </div>
      {agenda && <>
        <div className="rejilla-semana">
          {agenda.dias.map(d => <div key={d.fecha} className={`dia tarjeta${d.fecha === agenda.hoy ? ' hoy' : ''}`}>
            <div className="dia-cabeza"><span>{d.nombre}</span><b>{d.numero}</b></div>
            {d.pacientes.length === 0 ? <p className="dia-vacio">{busquedaAgenda.trim()?"Sin coincidencias":"Sin llamadas"}</p>
              : d.pacientes.map(p => <button type="button" onClick={()=>abrirFicha(p)} key={p.id} className={`cita cita-interactiva${p.alerta ? ' caliente' : ''}`}>
                <b>{p.nombre}</b>
                <small>{porcentaje(p.probabilidad)} · {NOMBRE_ESTADO[p.estado]}</small>
              </button>)}
          </div>)}
        </div>
        <div className="tarjeta tarjeta-pad" style={{ marginTop: 16 }}>
          <h2 className="tarjeta-titulo">Pendientes sin fecha</h2>
          {agenda.sin_agendar.length === 0 ? <p className="tarjeta-sub">{busquedaAgenda.trim()?"No hay pendientes que coincidan.":"No hay pendientes sin agendar."}</p> :
            <div className="pendientes">{agenda.sin_agendar.map(p =>
              <div className="agenda-pendiente-fila" key={p.id}>
                <button type="button" className="agenda-pendiente-nombre" onClick={() => abrirFicha(p)}
                  aria-label={`Ver ficha de ${p.nombre}`}>{p.nombre}</button>
                <span className={'agenda-pendiente-riesgo ' + (p.alerta ? 'riesgo-alto' : 'riesgo-bajo')}>
                  {porcentaje(p.probabilidad)}
                </span>
                <input type="date" min={hoy} aria-label={`Agendar a ${p.nombre}`}
                  onChange={e => cambiar(p.id, { fecha_agendada: e.target.value })} />
              </div>)}</div>}
        </div>
      </>}
    </div>}
    <p className="aviso-prototipo" style={{ marginTop: 20 }}>
      Prototipo académico. Registre únicamente información ficticia o anonimizada.
    </p>
    <style>{`
      .seguimiento-lista {width:100%;min-width:0}
      .ficha-modal {position:fixed;inset:0;margin:auto;width:min(740px,calc(100% - 24px));max-height:90dvh;padding:0;border:1px solid var(--filete);border-radius:16px;background:var(--superficie);color:var(--tinta);overflow:auto;box-shadow:0 18px 70px #0005}
      .ficha-modal::backdrop {background:rgba(15,30,40,.55)}
      .ficha-modal-cabecera {position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 20px;background:var(--superficie);border-bottom:1px solid var(--filete)}
      .ficha-modal-cuerpo {padding:16px 20px 20px}
      .agenda-pendiente-fila {
        display:grid; grid-template-columns:minmax(0,1fr) minmax(80px,auto) minmax(150px,190px);
        align-items:center; gap:16px; padding:10px 14px; min-width:0;
        border:1px solid var(--filete); border-radius:12px; background:var(--superficie);
      }
      .agenda-pendiente-nombre {
        display:block; width:fit-content; max-width:100%; min-width:0;
        border:0; background:transparent; color:var(--acento-texto,var(--tinta));
        font:inherit; font-weight:700; text-align:left; padding:6px 0;
        cursor:pointer; overflow-wrap:anywhere; white-space:normal;
      }
      .agenda-pendiente-nombre:hover {text-decoration:underline}
      .agenda-pendiente-nombre:focus-visible {outline:2px solid currentColor; outline-offset:3px; border-radius:4px}
      .agenda-pendiente-riesgo {font-weight:700;white-space:nowrap;justify-self:end}
      .agenda-pendiente-fila input[type="date"] {
        width:100%; min-width:0; box-sizing:border-box; padding:8px 12px;
        border:1px solid var(--filete); border-radius:var(--radio-sm);
        background:var(--superficie); color:var(--tinta); font:inherit;
      }
      @media (max-width:650px) {
        .agenda-pendiente-fila {grid-template-columns:minmax(0,1fr) auto;gap:8px 12px}
        .agenda-pendiente-fila input[type="date"] {grid-column:1 / -1}
      }
      .agenda-buscar {margin-bottom:16px}
      .agenda-buscar .barra-filtros {padding-inline:0}
      .cita-interactiva {display:block;width:100%;text-align:left;cursor:pointer;font:inherit}
      .cita-interactiva:focus-visible {outline:2px solid currentColor}
      .ficha-modal .campo-registro input,
      .ficha-modal .campo-registro select,
      .ficha-modal .campo-registro textarea {
        width: 100%; min-height: 42px; padding: 10px 12px; border: 1px solid var(--filete);
        border-radius: var(--radio-sm); color: var(--tinta); background: var(--superficie); font-size: 15px;
      }
    `}</style>
  </div>
}
