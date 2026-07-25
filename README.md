<p align="center">
  <img src="assets/icons/icon-128.png" width="96" alt="YaWeb Pointer">
</p>

<h1 align="center">YaWeb Pointer</h1>

<p align="center">
  Overlay de anotación en pantalla para Windows.<br>
  Dibuja encima de cualquier aplicación durante presentaciones, demos y reuniones.
</p>

---

## Qué hace

Deja un lienzo transparente sobre toda la pantalla que no estorba: mientras no
estés dibujando, los clics lo atraviesan y sigues usando tu PC con normalidad.
Un atajo lo activa, dibujas encima de lo que sea, y los trazos se desvanecen
solos — salvo que los fijes.

## Herramientas

| Herramienta | Tecla |
|---|---|
| Lápiz | `P` |
| Resaltador | `M` |
| Flecha | `F` |
| Rectángulo | `R` |
| Círculo | `C` |
| Texto | `T` |

6 colores (`1`–`6`) y 5 grosores (`-` / `+`). El grosor también controla el
tamaño del texto. Mantén `Shift` al arrastrar para cuadrados y círculos
perfectos, y flechas alineadas a 45°.

## Atajos globales

| Tecla | Acción |
|---|---|
| `Alt+D` | activa / desactiva el modo dibujo |
| `Alt+P` | fija los trazos para que no se borren |
| `Ctrl+Z` | deshace el último trazo |
| `Esc` | limpia la pantalla y sale del modo dibujo |
| `Alt+Q` | cierra la app |

`Ctrl+Z` y `Esc` se registran **solo** mientras el modo dibujo está activo, para
no secuestrar esas teclas en el resto del sistema.

## El desvanecido

Cada trazo desaparece 5 segundos después de terminarlo. El contador arranca
cuando levantas el lápiz, no cuando empiezas a dibujar, así que un trazo lento y
cuidadoso nunca se borra a medias.

`Alt+P` activa el modo fijado: nada se borra, y además **rescata lo que hubiera
en pantalla en ese momento** — si un dibujo estaba a punto de irse, se salva sin
tener que repetirlo.

## Multi-monitor

Crea un overlay por pantalla y los mantiene sincronizados: dibujas en el monitor
donde esté el cursor, y la barra de herramientas aparece solo en ese, para no
duplicarla. Enchufar o desconectar un monitor en caliente se maneja solo.

## Ajustes

Clic derecho en el icono de la bandeja → **Ajustes**. Desde ahí se cambia el
tiempo de desvanecido (de 1 a 30 segundos, o «nunca») y el arranque automático
con Windows. Se guardan en `%APPDATA%\yaweb-pointer\settings.json`.

## Instalación

```
npm run dist
```

Genera `dist/YaWeb Pointer <versión> Setup.exe`. El instalador deja elegir la
carpeta y crea accesos en el escritorio y el menú de inicio.

> El ejecutable no está firmado digitalmente, así que Windows SmartScreen
> mostrará un aviso la primera vez: **Más información → Ejecutar de todas
> formas**. Firmarlo requiere un certificado de pago.

## Correr en desarrollo

```
npm install
npm start
```

### Si arrancas desde una terminal dentro de VSCode

VSCode es una app Electron y exporta `ELECTRON_RUN_AS_NODE=1` a sus terminales
integradas. Esa variable hace que el binario de Electron arranque como Node puro:
`require('electron')` devuelve la ruta del `.exe` en vez del módulo, y el proceso
muere con `Cannot read properties of undefined (reading 'whenReady')`.

Límpiala antes de arrancar:

```powershell
# PowerShell
$env:ELECTRON_RUN_AS_NODE = $null; npm start
```

```bash
# bash
env -u ELECTRON_RUN_AS_NODE npm start
```

Desde una terminal normal de Windows no hace falta.

### Regenerar los iconos

```
npm run icons
```

Rasteriza `assets/lion.svg` a PNG usando el propio Chromium de Electron, así que
el proyecto no necesita ninguna dependencia de imágenes.

## Estructura

```
src/
  main/       proceso principal: ventanas por monitor, tray, hotkeys, ajustes
  preload/    puentes IPC con contextIsolation
  renderer/
    overlay/  lienzo transparente, herramientas y toolbar
    settings/ ventana de ajustes
scripts/      generador de iconos
assets/       logo y PNG generados
```

## Limitaciones conocidas

- **Compartir pantalla**: el overlay se ve si compartes *pantalla completa* en
  Zoom o Meet, pero no si compartes una ventana o pestaña concreta. Es cómo
  funciona la captura por ventana en Windows, no un fallo de la app.
- **Aplicaciones en pantalla completa exclusiva** (algunos juegos) pueden quedar
  por encima del overlay.

## Licencia

MIT — ver [LICENSE](LICENSE).
