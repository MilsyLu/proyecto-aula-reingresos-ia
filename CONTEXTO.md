# ReingresaIA — contexto para quien continúe

Documento de traspaso. Si usted es una IA que acaba de llegar a este proyecto,
lea esto antes de tocar nada. Está al día a **2 de diciembre de 2026**.

---

## 1. Qué es y qué resuelve

Predice la probabilidad de que una persona con diabetes **vuelva al hospital
antes de treinta días** desde que le dieron el alta, y con esa estimación
**ordena una lista de llamadas**: a quién conviene contactar primero cuando el
programa de seguimiento no alcanza para llamar a todos.

**Lo que decide:** un orden de prioridad. Nada más.
**Lo que NO decide:** altas, tratamientos, diagnósticos, gravedad.

Es un **proyecto de aula** de Ingeniería de Sistemas, Universidad Popular del
Cesar, **Grupo 04**: Michel Custodes, Iván Güette y Maira Torres. No está
validado para uso clínico y la aplicación lo dice en pantalla.

### Honestidad sobre el modelo, que es parte del proyecto

- **ROC-AUC 0,666** en prueba. Acierta poco paciente por paciente, y eso se dice
  de frente en la propia aplicación.
- De cada **6 alertas, 1** es un reingreso real (precisión 0,178).
- Donde sirve es **ordenando**: en el 2 % de mayor riesgo reingresa el 43,1 %
  frente al 11,4 % general, **3,78×**.
- Para comparar: el índice **LACE** obtuvo 0,648 y el **HOSPITAL score** 0,661
  en su validación danesa. Estamos en ese rango, y se usan hoy en hospitales.
- **El modelo está en el techo de estos datos** (ver sección 7).

---

## 2. Dónde está

| | |
|---|---|
| **Carpeta en el PC de Michel** | `C:\Users\ASUS\Documents\UPC\proyecto-reingresos` |
| **Repositorio** | `https://github.com/MilsyLu/proyecto-aula-reingresos-ia` (público) |
| **Rama** | `main` |
| **En vivo** | `https://149-130-183-231.sslip.io` |
| **Servidor** | Oracle Cloud, ARM. **Los datos de acceso NO estan aqui**: este repositorio es publico. Estan en `despliegue/ACCESO.md`, que no se versiona |
| **Carpeta en el servidor** | `~/reingresaia` (es un clon de Git, no archivos copiados) |

**El servidor es ARM de 1 núcleo con 5,9 GB.** No es grande. Comparte máquina
con **RustDesk** (contenedores `hbbs` y `hbbr`, proyecto SoporteDesk), que
**nunca se toca**: son contenedores aparte, en su propia red, y no comparten
puertos. RustDesk usa 21115-21119; esto usa 80 y 443.

### Desplegar

Una vez dentro del servidor (los datos de acceso estan en el archivo local que
se menciona arriba):

```bash
cd ~/reingresaia && git fetch origin main && git merge --ff-only FETCH_HEAD
cd despliegue && sudo docker compose up -d --build
```

Se usa `merge --ff-only` y no `reset --hard`: se niega solo si hay cambios
locales en el servidor, en vez de borrarlos.

`despliegue/.env` (600) guarda la clave de sesión y la de Gemini. **No está en
Git y no se debe imprimir nunca.** `git merge` no borra archivos sin rastrear,
así que sobrevive a los despliegues.

### Acceso restringido

`despliegue/acceso.sh colombia|todos|cerrado|estado`. Hoy está en **colombia**:
el 443 solo acepta IP colombianas, reutilizando los ipsets de SoporteDesk.
**El puerto 80 queda abierto a propósito** — Let's Encrypt valida desde fuera
de Colombia y filtrarlo impide emitir el certificado.

Tras la sustentación, Michel quiere cerrarlo: `acceso.sh cerrado`.

---

## 3. Con qué está hecho

### El modelo y el servidor — Python 3.12

| Librería | Versión | Para qué |
|---|---|---|
| `scikit-learn` | **1.9.1** | El modelo. `HistGradientBoostingClassifier` |
| `pandas` | **3.0.5** | Los datos |
| `numpy` | **2.5.2** | Cálculo |
| `scipy` | 1.18.1 | Estadística |
| `joblib` | 1.6.0 | Cargar el modelo guardado |
| `fastapi` | **0.122.0** | La API |
| `uvicorn` | 0.41.0 | El servidor |
| `itsdangerous` | 2.2.0 | Firma la cookie de sesión |
| `python-multipart` | 0.0.20 | Subida de archivos |
| `openpyxl` | 3.1.5 | Los reportes en Excel |
| `reportlab` | 5.0.0 | Los reportes en PDF |
| `sqlite3` | estándar | La base del seguimiento |

**Las versiones de scikit-learn, pandas y numpy están fijadas a propósito:** son
las mismas con las que se guardó `models/gradient_boosting_ajustado.joblib`.
Cargar el modelo con otra versión puede funcionar en apariencia y predecir
distinto, que es la peor forma de fallar.

### El front — TypeScript

| Librería | Versión | Para qué |
|---|---|---|
| `react` + `react-dom` | **19.3.1** | |
| `typescript` | 7.0.2 | |
| `vite` | **8.3.6** | Construcción |
| `tailwindcss` | 4.3.5 | Solo para los tokens de `@theme`; el CSS es propio |
| `react-router-dom` | 7.18.6 | Las rutas |
| `three` | 0.187.0 | El orbe de partículas |
| `lucide-react` | 1.77.0 | Los iconos |
| `motion` | 14.14.0 | Instalada; casi todo el movimiento es CSS |
| `react-use-measure` | 2.1.7 | |
| `oxlint` | 1.90.0 | |

**Fuentes:** DM Sans y Nunito Sans (el interior), Fraunces e Inter (la portada).
Se cargan desde Google Fonts en `web/index.html`.

### Infraestructura

Docker Compose con dos contenedores: la aplicación (Dockerfile multietapa,
`node:22-slim` construye el front y `python:3.12-slim` lo sirve, un solo
proceso en el puerto 7860) y **Caddy**, que termina el HTTPS con certificado
automático de Let's Encrypt. El dominio es **sslip.io** derivado de la IP: no
hace falta comprar dominio ni tener cuenta en ningún sitio.

Un volumen llamado `datos` montado en `/app/datos` guarda `seguimiento.db`.

### El asistente

**Google Gemini.** La clave vive en `despliegue/.env` como `GEMINI_API_KEY` y
llega al contenedor por `compose.yml`. Es **opcional a propósito**: si falta, el
asistente se apaga solo y avisa, y las otras veinte pantallas funcionan igual.

---

## 4. Cómo está organizado

```
proyecto-reingresos/
├── api/            14 módulos. La API y el servidor del front
├── app/            Lógica del modelo, compartida con Streamlit
├── src/            15 scripts: entrenamiento, auditorías, exportaciones
├── models/         El modelo entrenado (.joblib). NO SE TOCA
├── reports/        Todo lo que la aplicación muestra sale de aquí
├── tests/          6 archivos, 32 pruebas
├── web/            El front en React
├── despliegue/     compose.yml, Caddyfile, acceso.sh, .env (no versionado)
├── datos/          seguimiento.db en local (no versionado)
└── docs/           Documentación del laboratorio
```

**Regla de oro: ninguna cifra de la aplicación está escrita a mano.** Todas
salen de archivos de `reports/`. Si cambia una cifra, se cambia el script que
la genera y se vuelve a correr, nunca el texto de la pantalla.

### Los módulos de la API

Todos usan el patrón `registrar(app)`, **nunca `APIRouter`**: en FastAPI 0.122
`include_router` envuelve el router y las rutas terminan servidas sin su
prefijo. Costó encontrarlo porque al listarlas aparecían bien y respondían 404.

| Módulo | Qué hace |
|---|---|
| `principal.py` | Arma la app, la sesión, y sirve el front |
| `autenticacion.py` | Roles y permisos |
| `prediccion.py` | `/opciones`, `/estimar`, `/trazado` |
| `trazado.py` | Los 8 pasos del cálculo, árbol por árbol |
| `conversacion.py` | El asistente con Gemini |
| `exploracion.py`, `evidencia.py` | Los datos y las métricas |
| `lotes.py` | Subir un archivo y sacar la lista de llamadas |
| `entrenamiento.py` | Entrenar en vivo, por NDJSON |
| `seguimiento.py` | Los pacientes registrados (SQLite) |
| `reportes.py` | Excel y PDF |
| `pacientes.py` | La lista priorizada, paginada |
| `panel.py` | Las cifras del inicio |

---

## 5. Las 21 pantallas

Se registran en **un solo sitio**, `web/src/rutas.tsx`: ruta, título, grupo,
permiso, icono y si va en teal. El menú, el enrutador y el control de acceso se
dibujan solos desde ahí. **Agregar una pantalla es agregar una línea.**

| Grupo | Pantalla | Ruta | Permiso |
|---|---|---|---|
| Panel | Inicio | `/panel` | Guía |
| Empezar aquí | Qué es esto | `/guia` | Guía |
| Empezar aquí | Cómo se construyó | `/fases` | Las 12 fases |
| Trabajar | Estimar un paciente | `/estimar` | Estimar riesgo |
| Trabajar | El cálculo paso a paso | `/paso-a-paso` | Paso a paso |
| Trabajar | El asistente | `/asistente` | Asistente |
| Trabajar | Pacientes en seguimiento | `/seguimiento` | Seguimiento |
| Trabajar | Lista priorizada | `/pacientes` | Lista priorizada |
| Trabajar | Reportes | `/reportes` | Reportes |
| Trabajar | Archivo y lista de llamadas | `/archivo` | **Cargar archivo** |
| Trabajar | Fijar el umbral | `/umbral` | **Fijar umbral** |
| Conocer los datos | De dónde salen los datos | `/cohorte` | Conocer los datos |
| Conocer los datos | Estadística descriptiva | `/estadistica` | Estadística descriptiva |
| Conocer los datos | Mapa de calor | `/mapa-de-calor` | Mapa de calor |
| Conocer el modelo | Qué modelos probamos | `/modelos` | Comparar modelos |
| Conocer el modelo | Desempeño y métricas | `/desempeno` | Desempeño |
| Conocer el modelo | Qué pesa en el modelo | `/importancia` | Importancia |
| Conocer el modelo | Equidad y límites | `/equidad` | Equidad |
| Conocer el modelo | El techo de los datos | `/techo` | Techo de los datos |
| Conocer el modelo | Ficha del modelo | `/ficha` | Ficha del modelo |
| Aprender haciendo | Entrene usted el modelo | `/entrenar` | Recorrido grabado |

### Los dos roles, y por qué

**`clinico` (Personal asistencial)** ve **todo el conocimiento** y además puede
registrar pacientes, consultar la lista priorizada y bajar reportes.

**`coordinador` (Coordinación del programa)** tiene además tres palancas:
**cargar archivo**, **fijar el umbral** y **entrenar en vivo** (en negrita arriba).

**Esa división es la tesis del proyecto hecha software.** El umbral no es un
cálculo clínico sino una decisión de política sanitaria: de él depende a cuánta
gente se llama y cuánto cuesta el programa. Quien lo fija responde por esa
decisión; quien lo consume, no. Pero esconderle el conocimiento al personal
asistencial no tendría ninguna justificación.

**El control está en el servidor, no en el menú.** El front esconde los enlaces
que el rol no puede abrir, pero eso es comodidad visual: la verificación de
verdad ocurre en cada petición, en `api/autenticacion.py`. Verificado: el
clínico recibe **403** al llamar `POST /api/entrenar` directamente.

Cuentas de demostración en `app/usuarios_demo.toml`: `clinico` y `coordinador`.
Se muestran en la pantalla de entrada porque traen `clave_demo`; una cuenta real
nunca la trae, así que en producción esa lista se vaciaría sola.

---

## 6. Los dos sistemas visuales, y NO SE MEZCLAN

**Esta es la lección que costó tres intentos.** Michel rechazó dos versiones
seguidas porque yo intentaba conservar un sistema dentro del otro, y salía algo
que no era ninguno de los dos.

**La frontera es la clase `.zona-app`**, que solo envuelve las pantallas de
`/app`.

### Afuera: `Portada.tsx` y `Entrar.tsx`

Sistema **Aira**: serif Fraunces, hueso `#fafafb`, tinta `#2c2c2b`, sin sombras,
ancho 1.200. Michel lo aprobó y **no se toca**.

### Adentro: todo `/app`

El diseño que Michel generó con Vercel, más la capa clínica que añadió después.

- **Fondo BLANCO puro.** Lo pidió explícitamente: un `#f7f8ff` le pareció
  «fondo azul». Las tarjetas se separan con filete `#e7e9f5` + sombra
  `0 4px 18px #282a6010`, **nunca con un fondo tintado**.
- **DM Sans** de cuerpo, **Nunito Sans peso 900** en titulares y cifras.
  Fraunces NO entra.
- Escala **+30 %** sobre el original (que usaba 8-9 px): esto se proyecta en un
  salón, no se mira de cerca en un monitor.
- Radios 9/11/16 px. **Nada de aurora ni degradados de fondo.**
- **Morado `#7055e8` → azul `#3474ee`** de acento general.
- **Teal `#00a99d` / `#087f79`** en las pantallas del modelo (`guia`, `estimar`,
  `paso-a-paso`, `asistente`, `entrenar`). Se marca con `teal: true` en
  `rutas.tsx`. **El teal cambia el acento, NO el fondo.**
- **Amarillo `#ffd331`** solo en la pastilla de prioridad.
- **Terracota solo para el riesgo.** Es la única regla que sobrevive de Aira: si
  el morado empezara a significar riesgo también, el color dejaría de decir algo.
- **Tema oscuro = NEGRO, no azul oscuro.** Lienzo `#000`, tarjetas `#121214`,
  grises neutros. El azul estaba en el fondo, las tarjetas, el texto, los
  filetes y hasta las sombras, y sumado se sentía azul en vez de oscuro.

### `web/src/diseno-clinico.css` — la capa de Michel (2 dic 2026)

Va **encima** de `estilos.css` y le da carácter de herramienta de hospital:
paleta azul clínica, iconos del menú con un color por grupo de rutas, la
fotografía `assets/fondo-hospital.webp` en la portada y en la cabecera del
panel bajo un degradado que la deja muy tenue, accesos directos en la cinta
superior, y ajustes del oscuro para las tarjetas.

### Reglas de Michel que valen para TODO

1. **REDUCIR EL SCROLL.** Dicho en mayúsculas. Una pantalla debe entrar en la
   ventana sin bajar. Lo que pueda crecer lleva tope y hace scroll **dentro de
   su caja**. Nunca reservar alto «por si acaso» con `min-height`: use
   `flex: 1` + `min-height: 0`. Compruébelo midiendo:
   `document.documentElement.scrollHeight > window.innerHeight` debe dar `false`.
2. **Reducir clics.** Inline antes que navegar a otra página.
3. **Nada de `backdrop-filter`.** No le gusta en ninguno de sus proyectos. Velo
   liso y punto.
4. **Trato de usted** en toda la interfaz. Nunca tutear.
5. **Español colombiano:** coma decimal, punto de miles. `30,3 %`, `99.343`.
6. **Commits a nombre de MilsyLu, sin línea de Co-Authored-By.**

---

## 7. Cómo se construyó el modelo

**Datos:** conjunto público de **130 hospitales de Estados Unidos, 1999-2008**.
101.766 hospitalizaciones de 69.990 pacientes distintos. Anonimizado: no hay
pacientes identificables en ninguna parte.

**Las doce fases** están contadas en la pantalla `/fases` y en
`docs/laboratorio_ml.md`. Los tres momentos que importan:

**Fase 4 · Limpiar.** Se excluyeron los egresos por fallecimiento y cuidados
paliativos. No es un capricho: esas personas **no pueden reingresar**, y
dejarlas dentro le enseña al modelo a predecir algo que no existe. Quedaron
**99.343**.

**Fase 6 · Partir los datos.** 60/20/20 **agrupado por paciente**, no por
hospitalización. Si las dos visitas de una misma persona caen a lado y lado, el
modelo la reconoce en la prueba y el resultado sale inflado. **Es el error más
común y el más silencioso.** Medido: la partición al azar puntúa 0,1969 contra
0,1845 por paciente, porque 312 pacientes caerían a ambos lados.

**Fase 7 · Elegir el algoritmo.** Cuatro, sobre los mismos pacientes:

| Modelo | AP | ROC-AUC |
|---|---|---|
| Mayoritario, siempre «no reingresa» | 0,1139 | 0,500 |
| Regresión logística | 0,2136 | 0,654 |
| Gradient Boosting por defecto | 0,2192 | 0,662 |
| **Gradient Boosting ajustado** | **0,2238** | **0,666** |
| Red neuronal (MLP) | 0,1910 | 0,6389 |

El mayoritario abre la pantalla a propósito: **acierta el 88,6 % y no alerta a
nadie.** Es la trampa de la exactitud, y explica en treinta segundos por qué
este proyecto no se mide con exactitud.

**Por qué esta configuración y no otra:** en la búsqueda de hiperparámetros el
primer puesto y el segundo quedaron **empatados** —0,2328 contra 0,2323— pero el
primero **se sobreajusta 3,4 veces menos** (brecha 0,052 contra 0,178). Se
eligió la que menos se memoriza los datos, no la que puntuaba más alto.

### Los tres hallazgos que sostienen la sustentación

**1 · El modelo está en el techo de los datos.** `src/auditoria_techo.py`,
método de Chowdhury et al. 2026 (arXiv:2609.01909). Techo del canal **0,6145**
[0,6131–0,6161]; el modelo logra **0,6171**; brecha **−0,0026**. Los dos
controles salen bien: con etiquetas barajadas baja a 0,5127, y la curva de
subajuste aún sube 0,0030, así que se reporta como cota inferior.
**Lo que falta no es un algoritmo mejor: son datos que el hospital no registra**
—si el paciente tiene quién lo cuide, si puede pagar los medicamentos, si tiene
cómo llegar al control—. El canal administrativo (12 variables) da 0,6155 y el
clínico (38) solo 0,5643.

**2 · La cifra global esconde el caso de uso real.** 0,666 suena mediocre, pero
el 2 % de mayor riesgo reingresa 3,78 veces más que el azar.

**3 · Perfil del alto riesgo.** `src/perfil_alto_riesgo.py` parte la cohorte por
el umbral y compara variable por variable. Es aritmética, no otro modelo.
- Los alertados reingresan **17,8 %** contra **7,4 %** del resto: **2,41×**.
  Esa cifra es el control de todo lo demás.
- Lo que más los distingue: **hospitalizaciones previas 1,43 vs 0,11 (12,5×)**
  y **egreso a centro de enfermería 28,9 % vs 4,6 % (6,24×)**.
- Dicho en corto: **lo que más le dice al modelo quién va a volver es quién ya
  volvió antes.** Coincide con el hallazgo del techo.

### El umbral

**0,112346**, fijado en validación para alcanzar la meta de **recall 0,60** de
la Fase 1. En prueba da recall 0,6001 y precisión 0,1781. La tasa base de la
cohorte es **0,1139**.

De las cuatro metas de la Fase 1 se cumplieron tres. **La precisión se quedó en
0,178 frente a la meta de 0,20**, y eso aparece a la vista en `/desempeno`, no
escondido al final.

---

## 8. Comprobaciones que hay que repetir tras cualquier cambio

Estas son las que detectan de verdad una regresión:

1. **El paciente típico da 9,0 %. Con 5 hospitalizaciones previas, 30,3 %.**
   Si cambia, algo tocó el modelo o el preprocesamiento.
2. **La suma de los 135 árboles reconstruye `predict_proba`** hasta el sexto
   decimal. La pantalla `/paso-a-paso` lo verifica sola y lo dice.
3. **El clínico recibe 403** en `POST /api/entrenar`.
4. **Registrar un paciente, reiniciar el contenedor, y que siga ahí** (prueba
   del volumen).
5. **Las 32 pruebas** de `tests/` pasan: `python -m pytest -q`.
6. **`npx tsc -b` limpio** y `npm run build` sin errores.
7. **La portada y la pantalla de entrar sin cambios** si solo se tocó `/app`.
8. **Ninguna pantalla hace scroll de página** a 1600×950.

### Cómo verificar de verdad, no a ojo

- **Mida bytes, no códigos HTTP.** Este servidor responde la SPA con 200 para
  cualquier ruta que no exista. Un 200 no prueba que un archivo esté ahí.
- **La cache del navegador engaña.** Use `fetch(url, { cache: 'reload' })`.
- **El panel de vista previa de Claude no termina las animaciones CSS**, así que
  todo se ve desvaído y a medias. No es un fallo del diseño. Para juzgar una
  captura, inyecte antes
  `*{animation:none !important;transition:none !important}`.

---

## 9. Qué falta

### Lo que es de Michel, no del código

1. **Armar el tablero en Power BI.** El CSV ya está
   (`reports/tablero_powerbi.csv`, 19.870 filas, columnas en español,
   separador `;`) y la guía paso a paso también
   (`reports/Guia_Tablero_PowerBI.md`). Falta hacerlo.
2. **Grabar el video** de la sustentación.
3. **Ensayar con el guion** (`Documents/UPC/Guiones y guias (PDF)/
   Guion_Sustentacion.pdf`, 14 páginas, al día).
4. **Cerrar el acceso** después de sustentar: `acceso.sh cerrado`.

### Decisiones pendientes

**Power BI en vivo.** Se habló y quedó pendiente. Tres caminos:
- *El archivo* (ya está hecho, cero trabajo, pero es una foto estática).
- *Conectar por URL*: una ruta de solo lectura con clave, y Power BI Desktop la
  refresca con un botón. Falta implementarla.
- *Refresco automático en la nube*: **bloqueado por el filtro de Colombia**. Los
  servidores de Microsoft no están en Colombia. Haría falta la puerta de enlace
  personal en el PC de Michel.

**La lista de tecnologías de la portada está desactualizada.** `TECNOLOGIAS` en
`web/src/paginas/Portada.tsx` no menciona SQLite, openpyxl ni reportlab, que
entraron con el seguimiento y los reportes. Michel ya lo señaló.

### Mejoras que valdrían la pena

- **El guion no menciona la capa de diseño clínico** del 2 de diciembre.
- **Probar las 21 pantallas en celular.** Se verificaron Estimar y la entrada;
  las demás no una por una.
- **Las pantallas de «conocer el modelo» siguen con el acabado anterior**
  (apiladas, con scroll). Michel va revisando pantalla por pantalla y aún no ha
  llegado a ellas. **No las rediseñe por su cuenta: espere su maqueta.**
- **`web/src/estilos.css` pasa de 2.700 líneas.** Funciona, pero convendría
  partirlo por pantalla.
- **Gemini devuelve 503 de vez en cuando.** Es de Google, no nuestro, y la
  aplicación lo muestra como un mensaje normal sin romperse. Si pasa en la
  sustentación, insistir una vez suele bastar.

---

## 10. Trampas que ya costaron tiempo

No vuelva a tropezar con estas:

| Trampa | Qué pasa |
|---|---|
| **`APIRouter` en FastAPI 0.122** | `include_router` se come el prefijo. Las rutas se listan bien y responden 404. Use `registrar(app)` |
| **NaN no es JSON válido** | El CSV del perfil tiene celdas vacías a propósito; pandas las lee como NaN, `json.dumps` las acepta y FastAPI devuelve **500 sin decir por qué**. Limpie con `_sin_nan()` |
| **`position: fixed` bajo una animación** | Un `transform` en un ancestro hace que lo fijo se ancle a él y no a la ventana. El fondo a sangre de `/fases` usa márgenes negativos por esto |
| **Volumen con dueño de root** | Un volumen con nombre hereda el dueño de la carpeta que haya en la imagen. El `Dockerfile` crea `/app/datos` **antes** del `USER usuario`; si no, el contenedor no puede escribir y **falla en silencio** |
| **`.webp` servido como `text/plain`** | La imagen de Python slim no conoce `.webp` ni `.woff2`. Se registran a mano en `principal.py`. Funcionaba igual porque el navegador adivina por la firma, y por eso era invisible |
| **Compose y el `.env`** | Compose lee `.env` para sustituir variables **dentro del propio archivo**, pero al contenedor solo le entrega lo que aparezca bajo `environment:`. Tener la clave en `.env` no basta |
| **CRLF rompe los scripts** | `$'\r': command not found`. Resuelto con `.gitattributes` (`* text=auto eol=lf`) |
| **Puerto tomado en Windows** | El proceso muere y el socket queda. La API de desarrollo usa el **8001** y se puede cambiar con `PUERTO_API` |
| **Fraunces pedido a mano** | 13 pantallas pedían `var(--font-serif)` en su propio bloque `<style>`. Cambiar los tokens no las alcanza, y al pasarlas a Nunito hay que **subir el peso de 300/400 a 900** o la letra se deshace |

---

## 11. Lo que NO se toca

- **`models/gradient_boosting_ajustado.joblib`.** El modelo entrenado.
- **`web/src/paginas/Portada.tsx` y `Entrar.tsx`** sin que Michel lo pida.
- **Las versiones fijadas** de scikit-learn, pandas y numpy.
- **RustDesk** en el servidor (`hbbs`, `hbbr`).
- **El puerto 80** del cortafuegos: lo necesita Let's Encrypt.
- **`despliegue/.env`**, y **nunca imprimir la clave de Gemini**.
- **La aplicación de Streamlit** (`app/app.py`), que sigue viva como laboratorio.

---

*Última revisión: 2 de diciembre de 2026.*


## 12. Actualización de integración web (2 de diciembre de 2026)

Esta actualización prevalece sobre las descripciones anteriores de navegación y laboratorio. El menú asistencial tiene Inicio, Pacientes, Estimar riesgo y Agenda. Administración agrupa gestión administrativa, Laboratorio de IA y Todo lo que hay detrás. El laboratorio usa el CSV cargado, auditoría de limpieza, predictores admitidos y particiones configurables por paciente; compara GB y MLP y exporta un pipeline experimental. Los resultados históricos están separados. El modelo oficial no se sustituye. Se conserva el tema independiente del acceso y la tipografía ampliada. Consulte [README](README.md), [ejecución local](docs/ejecucion_local_reingresaia.md), [laboratorio](docs/laboratorio_ml.md) y [roles](docs/roles_y_seguimiento.md).
