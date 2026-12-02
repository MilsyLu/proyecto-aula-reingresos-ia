import { Activity, ArrowLeft, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import { InterruptorTema } from '../componentes/InterruptorTema'
import { api, ErrorApi } from '../lib/api'
import { useSesion } from '../lib/sesion'

interface CuentaDemo {
  usuario: string
  clave: string
  rol: string
}

export function Entrar() {
  const { entrar, sesion } = useSesion()
  const navegar = useNavigate()
  const ubicacion = useLocation()
  const destino = (ubicacion.state as { desde?: string } | null)?.desde ?? '/app'

  const [usuario, setUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [demo, setDemo] = useState<CuentaDemo[]>([])

  useEffect(() => {
    if (sesion) navegar(destino, { replace: true })
  }, [sesion, destino, navegar])

  // Las cuentas de demostración solo existen en el prototipo. En producción la
  // API devuelve una lista vacía y este bloque no se dibuja.
  useEffect(() => {
    api.obtener<CuentaDemo[]>('/cuentas-demo').then(setDemo).catch(() => setDemo([]))
  }, [])

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (enviando) return
    setError(null)
    setEnviando(true)
    try {
      await entrar(usuario, contrasena)
      navegar(destino, { replace: true })
    } catch (falla) {
      setError(falla instanceof ErrorApi ? falla.message : 'No se pudo entrar.')
      setContrasena('')
    } finally {
      setEnviando(false)
    }
  }

  function usarCuenta(cuenta: CuentaDemo) {
    setUsuario(cuenta.usuario)
    setContrasena(cuenta.clave)
    setError(null)
  }

  return (
    <div className="acceso-clinico">
      <header className="acceso-cabecera">
        <div className="acceso-ancho">
          <Link to="/" className="acceso-marca">
            <span><Activity size={20} aria-hidden="true" /></span>
            ReingresaIA
          </Link>
          <div className="acceso-cabecera-acciones">
            <Link to="/" className="acceso-volver"><ArrowLeft size={16} aria-hidden="true" /> Portada</Link>
            <InterruptorTema />
          </div>
        </div>
      </header>

      <main className="acceso-ancho acceso-rejilla">
        <aside className="acceso-imagen">
          <div className="acceso-imagen-texto">
            <p>Reingreso a 30 días</p>
            <h2>Seguimiento hospitalario</h2>
            <p>Priorice las llamadas después del alta y consulte el estado de los contactos.</p>
          </div>
        </aside>

        <section className="acceso-clinico-tarjeta" aria-labelledby="acceso-titulo">
          <h1 id="acceso-titulo">Iniciar sesión</h1>
          <p className="acceso-descripcion">Ingrese con su cuenta para abrir el panel de seguimiento.</p>
          <form className="acceso-formulario" onSubmit={enviar} aria-busy={enviando}>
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
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button type="submit" className="pastilla pastilla-rellena" disabled={enviando}>
              {enviando ? 'Verificando…' : 'Entrar'}
            </button>
          </form>

          {demo.length > 0 && (
            <section className="acceso-demo" aria-labelledby="acceso-demo-titulo">
              <h2 id="acceso-demo-titulo">Cuentas de demostración</h2>
              <p>Seleccione una cuenta para completar el formulario.</p>
              <div className="acceso-demo-lista">
                {demo.map((cuenta) => (
                  <button key={cuenta.usuario} type="button" className="cuenta-demo"
                    onClick={() => usarCuenta(cuenta)} disabled={enviando}>
                    <UserRound size={16} aria-hidden="true" />
                    <span><strong>{cuenta.rol}</strong><small>{cuenta.usuario}</small></span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </section>
      </main>

      <footer className="acceso-ancho acceso-pie">
        Universidad Popular del Cesar · Grupo 04 · Prototipo académico pendiente de validación clínica.
      </footer>
    </div>
  )
}
