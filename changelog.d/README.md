# Notas de cada PR

Cada PR deja aquí lo que cambió, en un archivo propio (`<rama>.json`), y **no toca la versión**. Al mezclarlo, la Action "Versión al mezclar" (`.github/workflows/version-release.yml`) sube la versión, arma la entrada de Novedades en `constants/changelog.json` y borra la nota. Como cada PR escribe un archivo distinto, dos PRs nunca chocan por la versión.

```sh
npm run changelog:new            # patch (lo normal)
npm run changelog:new -- minor   # un módulo nuevo o un cambio grande
npm run changelog:new -- major   # solo para salir de beta (1.0.0)
```

```json
{
  "bump": "patch",
  "title": "",
  "items": ["Frases cortas para estudiantes y profes, sin detalles técnicos."],
  "highlights": ["Lo más importante, para el resumen al actualizar (hasta 3)."]
}
```

`title` es opcional. Si se mezclan varios PRs a la vez, salen en una sola versión con el `bump` más grande.
