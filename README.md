# Presencia · respiración conectada

Una app de respiración mínima para practicar la **respiración consciente conectada** de
*El proceso de la presencia* (*The Presence Process*, Michael Brown). Tiene la estética de
[Neyen](https://neyen.pradomacat.com) y no hace nada más.

## La práctica

- Se respira **por la nariz, con la boca cerrada**.
- La respiración es **conectada**: no hay pausa entre inhalar y exhalar.
- La inhalación y la exhalación **duran lo mismo**.
- Las sesiones duran **15 minutos como mínimo** (el libro propone dos al día: al despertar y antes de dormir).

## Qué tiene la app

- **Una bolita** que se expande al inhalar y se recoge al exhalar, sin detenerse nunca en los extremos.
  "Inhala" y "Exhala" aparecen solo en los primeros ciclos; después quedan la bolita y el tiempo que falta.
- **Dos velocidades**:

  | Velocidad | Inhala | Exhala | Ciclo | Respiraciones por minuto |
  |---|---|---|---|---|
  | Lenta | 2 s | 2 s | 4 s | 15 |
  | Rápida | 1,5 s | 1,5 s | 3 s | 20 |

- **Duración**: de 15 a 90 minutos, de 5 en 5.
- **Sonido de respiración** generado en el navegador (Web Audio, sin archivos de audio): ruido filtrado
  grave y cálido, con una resonancia nasal suave, que sigue el ritmo de la bolita. No se apaga en el cambio
  entre inhalar y exhalar, para que suene conectada. Al terminar suena una campana suave.
- La velocidad y la duración elegidas se recuerdan (`localStorage`: `presencia.speed`, `presencia.minutes`).
- Durante la sesión la pantalla no se apaga (Wake Lock, donde el navegador lo permite).
- Tocar la bolita (o `Esc`) termina la sesión antes de tiempo.

## Ligera a propósito

- Como en Neyen, el fondo es **un degradado CSS fijo** (el aura de la landing: cielo → crema → melocotón).
  No hay WebGL ni nada que se mueva en el fondo.
- Lo único que se mueve durante la sesión es la bolita: **su escala y su brillo**, dos animaciones
  (Web Animations API) de `transform` y `opacity` que corren en el compositor, sin JavaScript en cada
  fotograma. En reposo no se mueve nada; el anillo solo se dibuja una vez al abrir la app.
- El reloj de audio manda: la animación se resincroniza con él cada 10 s para que la bolita y el sonido
  no se desfasen en sesiones largas.

## Archivos

```
index.html   el marcado
style.css    colores, tipografía y layout (paleta de Neyen "Lente")
app.js       duración, velocidad, sonido y la bolita
```

HTML, CSS y JavaScript sin frameworks, sin dependencias y sin build.

## Probarla en local

Sirve la carpeta por http (con `file://` el navegador puede bloquear partes):

```bash
python -m http.server 5180
```

y abre http://localhost:5180.

## Tests

No tiene tests todavía.
