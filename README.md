# FiTracker

Web app instalable (PWA) para registrar comidas y macros, pasos y peso. No necesita servidor propio ni cuentas: los datos se guardan en el dispositivo.

## Probar en el PC

```powershell
cd C:\Users\Usuario\fitracker
python -m http.server 5173
```

Luego abre http://localhost:5173

## Instalar en el iPhone

Para usarla en el móvil tiene que estar publicada en una dirección HTTPS. La forma más fácil y gratis:

1. Entra en https://app.netlify.com/drop (cuenta gratuita).
2. Arrastra la carpeta `fitracker` entera.
3. Abre la URL que te da en **Safari** en el iPhone → Compartir → **Añadir a pantalla de inicio**.

Cuando cambie el código, vuelve a arrastrar la carpeta al mismo sitio en Netlify y la app se actualiza sola.

## Pasos del Mi Watch

Mi Watch → app **Mi Fitness** → Apple Salud (Perfil → Agregar cuentas → Salud de Apple).

Atajo de iOS: *Buscar muestras de salud* (Pasos, hoy) → *Calcular estadísticas* (Suma) → *Copiar al portapapeles*. Después, en la app, pulsa 📋 junto a Pasos.

kcal de los pasos ≈ pasos × peso (kg) × 0,0005. El factor se cambia en Ajustes.

## Datos

- Todo se guarda en el navegador del dispositivo (localStorage).
- Ajustes → Exportar / Importar sirve para hacer copias y para pasar datos entre el móvil y el PC.
- Los alimentos guardan sus valores por 100 g, por 100 ml o por unidad. Las entradas ya registradas conservan sus macros aunque luego edites o borres el alimento.
