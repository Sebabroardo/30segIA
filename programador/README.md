# Programador de videos

Un calendario en una planilla de Google que publica solo en YouTube e Instagram, gratis y con la compu apagada.
TikTok sigue por Buffer: no acepta programas hechos para uso propio.

## Instalarlo (una vez)

**A. Planilla y YouTube**
1. Con la cuenta de Google del canal, abrí https://sheets.new y ponele "Programador de videos".
2. Menú **Extensiones > Apps Script**. Borrá lo que aparece y pegá todo `Codigo.gs`.
3. En el engranaje (**Configuración del proyecto**), tildá **Mostrar el archivo de manifiesto "appsscript.json"**.
   Volvé al editor, abrí `appsscript.json`, borrá lo que tiene y pegá el de esta carpeta. Guardá los dos.
4. Cerrá Apps Script y recargá la planilla. Aparece el menú **Programador**.
5. **Programador > 1. Preparar la planilla**. Google pide permiso y puede avisar que la app no está verificada: es este
   mismo código. Si dice **"Se bloqueó esta app"** y no deja seguir, frená ahí (ver "Riesgos").
6. **Programador > 2. Probar YouTube**: tiene que mostrar el nombre del canal. No sube nada.

**B. Instagram**
1. En https://developers.facebook.com/apps creá una app de tipo Empresa y agregale Instagram.
2. En **Instagram > Configuración de la API con inicio de sesión de Instagram**, agregá la cuenta y tocá **Generar token**.
3. En la planilla, **Programador > 3. Conectar Instagram** y pegá esa clave ahí. No la mandes por chat ni la subas acá.

## Usarlo
- Los videos que se agregan a `agenda.json` aparecen solos en la planilla (una vez por hora) como **Falta tu OK**.
- Para que salgan, cambiá el estado a **Programado**. Con **Pausado** no salen.
- YouTube recibe el video hasta 24 horas antes y lo publica a la hora exacta. Después de eso, los cambios se hacen en
  YouTube Studio. Instagram sale a la hora indicada o hasta unos 5 minutos después.
- Si algo falla dice **REVISAR** y Google manda un mail. Nunca repite una publicación dudosa por su cuenta.

Formato de `agenda.json` (`youtube` e `instagram` son opcionales, por defecto `true`):
```json
[{"id": "2027-01-04-tema", "fecha": "2027-01-04T19:00:00-03:00", "video": "https://raw.githubusercontent.com/Sebabroardo/30segIA/main/videos/archivo.mp4", "titulo": "Título #shorts", "texto": "Texto con hashtags"}]
```

## Riesgos (al 28/12/2026)
- **Permiso bloqueado:** desde octubre de 2026 hay reportes de que Google bloquea programas personales que piden permiso de
  YouTube. Salida sugerida: vincular un proyecto propio de Google Cloud en modo "Prueba" con el dueño como usuario de
  prueba. En ese modo el permiso suele vencer a los 7 días y hay que renovarlo.
- **Video en privado:** la ayuda de YouTube dice que lo subido por un servicio sin verificar puede quedar en privado sin
  apelación; la guía de la API dice que no. Probar primero con un video que no importe perder.

## Probar el código
`node programador/pruebas/probar.js` simula Google, YouTube e Instagram. No publica nada.
