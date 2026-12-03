import { ArrowUpRight, Moon, Plus, Sun } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, ErrorApi } from '../lib/api'
import { useSesion } from '../lib/sesion'

interface CuentaDemo {
  usuario: string
  clave: string
  rol: string
}

type TemaAcceso = 'claro' | 'oscuro'
const CLAVE_TEMA_ACCESO = 'reingresaia-tema-acceso'

function leerTemaAcceso(): TemaAcceso {
  try {
    return sessionStorage.getItem(CLAVE_TEMA_ACCESO) === 'claro' ? 'claro' : 'oscuro'
  } catch {
    return 'oscuro'
  }
}

const PERFILES_DEMO: Record<string, { descripcion: string; accion: string; principal?: boolean }> = {
  clinico: {
    descripcion: 'Consulta de pacientes, estimación de riesgo, observaciones y agenda.',
    accion: 'Entrar como personal asistencial',
  },
  coordinador: {
    descripcion: 'Gestión operativa, carga de archivos, reportes y laboratorio de IA.',
    accion: 'Entrar como administrador',
    principal: true,
  },
}

export function Entrar() {
  const { entrar, sesion } = useSesion()
  const navegar = useNavigate()
  const ubicacion = useLocation()
  const destino = (ubicacion.state as { desde?: string } | null)?.desde ?? '/app'

  const [usuario, setUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState<string | null>(null)
  const [demo, setDemo] = useState<CuentaDemo[]>([])

  // El inicio de sesión abre en oscuro; el modo claro es opcional.
  // Su selección es independiente del tema elegido dentro del aplicativo.
  const [temaAcceso, setTemaAcceso] = useState<TemaAcceso>(leerTemaAcceso)

  useLayoutEffect(() => {
    const raiz = document.documentElement
    const anterior = raiz.getAttribute('data-tema')
    raiz.setAttribute('data-tema', temaAcceso)
    try {
      sessionStorage.setItem(CLAVE_TEMA_ACCESO, temaAcceso)
    } catch {
      // Funciona también sin acceso al almacenamiento.
    }
    return () => {
      if (anterior === null) raiz.removeAttribute('data-tema')
      else raiz.setAttribute('data-tema', anterior)
    }
  }, [temaAcceso])

  useEffect(() => {
    if (sesion) navegar(destino, { replace: true })
  }, [sesion, destino, navegar])

  useEffect(() => {
    let vigente = true
    api.obtener<CuentaDemo[]>('/cuentas-demo')
      .then((cuentas) => { if (vigente) setDemo(cuentas) })
      .catch(() => { if (vigente) setDemo([]) })
    return () => { vigente = false }
  }, [])

  async function iniciar(nombre: string, clave: string, origen: string) {
    if (enviando !== null) return
    setError(null)
    setEnviando(origen)
    try {
      await entrar(nombre, clave)
    } catch (falla) {
      setError(falla instanceof ErrorApi ? falla.message : 'No se pudo entrar.')
      if (origen === 'manual') setContrasena('')
    } finally {
      setEnviando(null)
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    void iniciar(usuario, contrasena, 'manual')
  }

  const tieneDemo = demo.length > 0
  const formulario = (
    <form className="acceso-formulario" onSubmit={enviar} aria-busy={enviando === 'manual'}>
      <div className="acceso-grupo">
        <label htmlFor="usuario">Usuario</label>
        <input id="usuario" name="username" className="campo" value={usuario}
          onChange={(e) => setUsuario(e.target.value)} autoComplete="username"
          autoCapitalize="none" spellCheck={false} required />
      </div>
      <div className="acceso-grupo">
        <label htmlFor="contrasena">Contraseña</label>
        <input id="contrasena" name="password" className="campo" type="password" value={contrasena}
          onChange={(e) => setContrasena(e.target.value)} autoComplete="current-password" required />
      </div>
      <button type="submit" className="acceso-boton principal" disabled={enviando !== null}>
        {enviando === 'manual' ? 'Verificando…' : 'Iniciar sesión'}
      </button>
    </form>
  )

  return (
    <div className="acceso-clinico">
      <header className="acceso-cabecera">
        <div className="acceso-ancho">
          <Link to="/" className="acceso-marca">
            <span><Plus size={19} strokeWidth={2.3} aria-hidden="true" /></span>
            ReingresaIA
          </Link>
          <div className="acceso-cabecera-acciones">
            <button
              type="button"
              className="acceso-cambiar-tema"
              aria-label={temaAcceso === 'oscuro' ? 'Activar modo claro' : 'Activar modo oscuro'}
              aria-pressed={temaAcceso === 'claro'}
              onClick={() => setTemaAcceso((actual) => actual === 'oscuro' ? 'claro' : 'oscuro')}
            >
              {temaAcceso === 'oscuro'
                ? <Sun size={16} strokeWidth={1.8} aria-hidden="true" />
                : <Moon size={16} strokeWidth={1.8} aria-hidden="true" />}
              <span>{temaAcceso === 'oscuro' ? 'Modo claro' : 'Modo oscuro'}</span>
            </button>
            <Link to="/" className="acceso-volver">Volver a la portada</Link>
          </div>
        </div>
      </header>

      <main className="acceso-fondo">
        <div className="acceso-rejilla">
          <div className="acceso-presentacion">
            <p className="antetitulo">Universidad Popular del Cesar</p>
            <h1>Acceso a <br />ReingresaIA</h1>
            <p className="acceso-introduccion">
              {tieneDemo
                ? 'Elija un perfil para explorar los indicadores y el flujo de seguimiento.'
                : 'Consulte el riesgo de reingreso hospitalario y organice el seguimiento después del alta.'}
            </p>
          </div>

          <section className="acceso-clinico-tarjeta" aria-labelledby="acceso-titulo">
            <h2 id="acceso-titulo">{tieneDemo ? 'Entrar a la demo' : 'Iniciar sesión'}</h2>
            <p className="acceso-descripcion">
              {tieneDemo ? 'Cada perfil abre las vistas que le corresponden.' : 'Ingrese con su cuenta para abrir el panel de seguimiento.'}
            </p>
            {tieneDemo ? (
              <>
                <div className="acceso-demo-lista">
                  {demo.map((cuenta) => {
                    const perfil = PERFILES_DEMO[cuenta.usuario]
                    return (
                      <section className="acceso-perfil" key={cuenta.usuario}>
                        <h3>{cuenta.rol}</h3>
                        {perfil && <p>{perfil.descripcion}</p>}
                        <button type="button" className={`acceso-boton${perfil?.principal ? ' principal' : ''}`}
                          onClick={() => void iniciar(cuenta.usuario, cuenta.clave, `demo:${cuenta.usuario}`)}
                          disabled={enviando !== null}>
                          {enviando === `demo:${cuenta.usuario}` ? 'Verificando…' : perfil?.accion ?? `Entrar como ${cuenta.rol}`}
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </button>
                      </section>
                    )
                  })}
                </div>
                {error && <p className="acceso-error" role="alert">{error}</p>}
                <details className="acceso-manual">
                  <summary>Iniciar sesión con mi cuenta</summary>
                  {formulario}
                </details>
              </>
            ) : (
              <>
                {formulario}
                {error && <p className="acceso-error" role="alert">{error}</p>}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}
