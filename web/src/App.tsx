import { useLayoutEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Armazon } from './componentes/Armazon'
import { useSesion } from './lib/sesion'
import { Entrar } from './paginas/Entrar'
import { Portada } from './paginas/Portada'
import { INICIO, PANTALLAS } from './rutas'

/** Las páginas públicas tienen un tema visual fijo, sin interruptor.
 * La portada conserva el oscuro original; el acceso mantiene su diseño claro.
 * No se altera la preferencia del tema dentro de la aplicación.
 */
function TemaPublico({ tema, children }: { tema: 'claro' | 'oscuro'; children: ReactNode }) {
  useLayoutEffect(() => {
    const raiz = document.documentElement
    const previo = raiz.getAttribute('data-tema')
    raiz.setAttribute('data-tema', tema)
    return () => {
      if (previo === null) raiz.removeAttribute('data-tema')
      else raiz.setAttribute('data-tema', previo)
    }
  }, [tema])
  return <>{children}</>
}

/** Mientras se le pregunta al servidor si la cookie sigue viva, no se decide nada. */
function Esperando() {
  return (
    <div style={{ minHeight: '60vh', display: 'grid', placeItems: 'center' }} aria-live="polite">
      <p className="antetitulo">Abriendo su sesión</p>
    </div>
  )
}

/**
 * Puerta de entrada del front. La de verdad está en la API, en cada ruta: esto
 * solo evita mostrar pantallas que de todas formas rebotarían.
 */
function Protegida({ children }: { children: ReactNode }) {
  const { sesion, cargando } = useSesion()
  const ubicacion = useLocation()

  if (cargando) return <Esperando />
  if (!sesion) return <Navigate to="/entrar" state={{ desde: ubicacion.pathname }} replace />
  return <>{children}</>
}

/** Control visual adicional: la API sigue verificando permisos al solicitar datos. */
function PermisoRuta({ permiso, children }: { permiso: string; children: ReactNode }) {
  const { sesion, cargando } = useSesion()
  if (cargando) return <Esperando />
  if (!sesion) return <Navigate to="/entrar" replace />
  if (!sesion.permisos.includes(permiso)) return <Navigate to="/app/panel" replace />
  return <>{children}</>
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<TemaPublico tema="oscuro"><Portada /></TemaPublico>} />
      <Route path="/entrar" element={<TemaPublico tema="claro"><Entrar /></TemaPublico>} />

      <Route
        path="/app"
        element={
          <Protegida>
            <Armazon />
          </Protegida>
        }
      >
        <Route index element={<Navigate to={INICIO} replace />} />
        {PANTALLAS.map(({ ruta, permiso, Componente }) => (
          <Route key={ruta} path={ruta} element={<PermisoRuta permiso={permiso}><Componente /></PermisoRuta>} />
        ))}
        <Route path="*" element={<Navigate to={INICIO} replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
