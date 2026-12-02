# Sistema cromático — ReingresaIA

**Rama:** `experiment/reingresaia-ui`. Este cambio es exclusivamente visual.
No modifica cálculos, permisos, endpoints, datos ni la organización aprobada.

## Criterio

Se aplica una base clínica de neutros azulados, con superficies claras,
filetes discretos y tipografía legible. La identidad de cada módulo se expresa
en el elemento activo del menú, el encabezado y las acciones principales.
No se pintan todas las tarjetas ni se confunde color decorativo con prioridad.

| Función | Acento claro | Fondo de selección |
| --- | --- | --- |
| Inicio | `#2F6F8F` azul clínico | `#E7F1F6` |
| Pacientes | `#3C8C87` verde azulado | `#E6F4F2` |
| Estimar riesgo | `#4B7DB0` azul evaluación | `#E8F0F9` |
| Agenda | `#5D8F6B` verde salvia | `#EAF4EC` |
| Gestión administrativa | `#6B728A` gris azulado | `#EEF1F5` |
| Laboratorio de IA | `#6E6AA8` violeta apagado | `#EEECF8` |

**Neutros claros:** fondo `#F5F8FA`, tarjetas `#FFFFFF`, texto
`#18323F`, bordes `#D7E3E8`, texto secundario `#4E6773`.

**Neutros oscuros:** fondo `#11181C`, tarjetas `#172126`, texto
`#E6F0F4`, bordes `#2B3B43`. Los acentos por módulo son más luminosos
en el menú oscuro, pero los botones mantienen fondos suficientemente oscuros
para texto blanco.

**Estados operativos:** pendiente en ámbar suave, agendado en azul,
contactado en verde y cerrado en gris. El riesgo alto utiliza rojo apagado
`#A3444D` en claro y `#F1B3B6` en oscuro; el riesgo bajo usa verde.
Nunca se modifica el umbral o la clasificación para adaptarlos al color.
La probabilidad y el nombre de estado deben permanecer visibles en texto.

## Archivos

- `web/src/paleta-clinica.css`: variables, colores por módulo, estados,
  formularios y adaptaciones al tema oscuro.
- `web/src/main.tsx`: importa la paleta **después** de
  `diseno-clinico.css`, de modo que la capa de color prevalece sin reescribir
  layouts ni componentes.
- `web/src/componentes/Armazon.tsx`: expone `data-seccion` para que
  el CSS identifique la pantalla activa; no cambia las rutas ni los permisos.

El menú asistencial permanece con Inicio, Pacientes, Estimar riesgo y Agenda.
Administración conserva Gestión administrativa y Laboratorio de IA, con carga
masiva reservada para administración.

## Verificación visual recomendada

En el navegador, comprobar inicio de sesión y las seis entradas de la barra,
tema claro y oscuro, campos en foco, badges de seguimiento, prioridad alta/baja,
tarjetas administrativas y las tablas con scroll. Revisar legibilidad en móvil.
Las comprobaciones automáticas de compilación y lint no sustituyen esta revisión.

## Ajuste de tema público y refinamiento de modo claro

La portada y la pantalla de inicio de sesión recuperan sus estilos anteriores
a la capa `paleta-clinica.css`. Se quitaron los interruptores de tema de ambas
pantallas y se presentan siempre en modo claro, sin borrar la preferencia
guardada para las pantallas internas. La fotografía y las secciones de la
portada mantienen su composición original.

Dentro de `/app` se utiliza un blanco más neutro (`#FBFCFD`) para el lienzo,
tarjetas blancas, bordes suaves (`#E0E8EC`) y acentos de menor saturación.
El usuario autenticado conserva el interruptor claro/oscuro.

La lógica de navegación por roles y los flujos asistenciales no se alteran.

## Revisión: portada oscura y modo claro interior diferenciador

- La portada `/` se fija en oscuro, manteniendo la composición existente y sin
  interruptor de tema. El acceso `/entrar` conserva su diseño previo y no
  ofrece cambio de tema.
- En `/app`, el modo claro incorpora fondos azulados suaves, menú por función
  con selección visible y tarjetas de indicadores con colores específicos.
- Los atajos del panel, las tarjetas administrativas y los grupos del
  laboratorio se diferencian con fondos y bordes semánticos, manteniendo
  tipografía legible y contraste.
- La lógica de roles, las seis secciones y la API permanecen iguales.
- La apariencia oscura del interior conserva los estilos existentes.
