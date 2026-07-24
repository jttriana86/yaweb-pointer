# YaWeb Pointer

Overlay de anotación en pantalla para Windows 11. Dibuja encima de cualquier cosa
durante presentaciones, demos o reuniones.

## Estado

Fase 1 — esqueleto: overlay transparente, always-on-top, click-through.

## Correr en desarrollo

```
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

Desde una terminal normal de Windows (fuera de VSCode) no hace falta.

## Atajos

| Tecla | Acción |
|---|---|
| `Alt+D` | activa/desactiva el modo dibujo |
| `Esc` | sale del modo dibujo |
| `Alt+Q` | cierra la app |

## Estructura

```
src/
  main/       proceso principal: ventanas, hotkeys, tray
  preload/    puente IPC con contextIsolation
  renderer/
    overlay/  lienzo transparente
assets/       logo y iconos
```
