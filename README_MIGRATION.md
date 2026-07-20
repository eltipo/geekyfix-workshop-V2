# Guía de Migración a Producción (JSON a SQLite)

La aplicación ha sido refactorizada para abandonar \`db.json\` como fuente primaria de datos en favor de una base de datos relacional SQLite (con modo WAL activado para mayor robustez) gestionada a través de Drizzle ORM. 

El modelo de clientes también ha sido actualizado para soportar simultáneamente los servicios de "Taller" y "Proyectos", eliminando el modo de interfaz global excluyente.

Sigue estos pasos cuidadosamente para ejecutar la migración en tu entorno de producción:

### 1. Resguardo de Datos (Backup Cold)
Antes de intervenir el sistema, realiza un backup por seguridad:
- Descarga el backup completo desde la interfaz de la aplicación actual (\`Configuración\` -> \`Backup\`).
- Guarda este archivo \`.zip\` en un lugar seguro.

### 2. Despliegue de Código
- Sube y aplica la última versión del código (el que incluye Drizzle y la refactorización). Si estás usando Docker, reconstruye la imagen.
- Asegúrate de detener temporalmente el tráfico a la aplicación si es posible, o realizarlo en una ventana de bajo tráfico para evitar que se escriba en \`db.json\` durante la migración.

### 3. Aplicar Schema a la Base de Datos
Dentro del contenedor de la aplicación, ejecuta el script para crear las tablas en SQLite. Esto generará el archivo \`data/db.sqlite\` con las estructuras necesarias.
\`\`\`bash
npx tsx scripts/apply-migrations.ts
\`\`\`

### 4. Ejecutar la Migración de Datos
Ejecuta el script que leerá el archivo \`data/db.json\` existente y transformará e insertará todos los registros (clientes, equipos, tickets, etc.) en SQLite.
\`\`\`bash
npx tsx scripts/migrate-db-json-to-sqlite.ts
\`\`\`
*(Este script es idempotente gracias a los manejos de conflictos en inserciones, pero se recomienda correrlo una vez sobre la base en blanco).*

### 5. Verificación de Integridad
Ejecuta el script de verificación. Éste script comparará la cantidad de elementos en \`db.json\` contra las filas generadas en SQLite para asegurar que no se haya perdido información.
\`\`\`bash
npx tsx scripts/verify-migration.ts
\`\`\`
*(Debes ver un mensaje de éxito indicando que las cantidades coinciden para todas las tablas).*

### 6. Reinicio y Salida a Producción
- Una vez que la verificación sea exitosa, asegúrate de reiniciar el proceso de Node (o el contenedor Docker) para que el servidor \`server.ts\` empiece a operar al 100% con SQLite.
- El archivo \`data/db.json\` seguirá existiendo en el volumen \`data/\` como un respaldo en frío, pero la aplicación ya no leerá ni escribirá en él.
