# FiTracker

Web app instalable (PWA) para registrar comidas y macros, pasos y peso. No necesita servidor propio ni cuentas: los datos se guardan en el dispositivo.

## Probar en el PC

```powershell
cd C:\Users\Usuario\fitracker
python -m http.server 5173
```

Luego abre http://localhost:5173

## Instalar en el iPhone

Publicada en GitHub Pages: https://montalvosanchezdavid-pixel.github.io/fitracker/

Ábrela en **Safari** en el iPhone → Compartir → **Añadir a pantalla de inicio**.

Para actualizarla basta con hacer `git push` a `main`: GitHub Pages la vuelve a publicar en un minuto y la app se actualiza sola al abrirla.

## Pasos del Mi Watch

Mi Watch → app **Mi Fitness** → Apple Salud (Perfil → Agregar cuentas → Salud de Apple).

Atajo de iOS: *Buscar muestras de salud* (Pasos, hoy) → *Calcular estadísticas* (Suma) → *Copiar al portapapeles*. Después, en la app, pulsa 📋 junto a Pasos.

kcal de los pasos ≈ pasos × peso (kg) × 0,0005. El factor se cambia en Ajustes.

## Datos

- Todo se guarda en el navegador del dispositivo (localStorage).
- Ajustes → Exportar / Importar sirve para hacer copias y para pasar datos entre el móvil y el PC.
- Los alimentos guardan sus valores por 100 g, por 100 ml o por unidad. Las entradas ya registradas conservan sus macros aunque luego edites o borres el alimento.
