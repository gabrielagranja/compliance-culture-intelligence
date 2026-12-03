# Políticas de ejemplo del asistente documental

Corpus **ficticio** que consulta el asistente documental (cambio OpenSpec `add-policy-assistant`). No describe a ninguna organización real ni constituye asesoramiento jurídico. Las políticas están pendientes de revisión por Ethical Strategists.

| Archivo | Política |
| --- | --- |
| [POL-REGALOS.md](POL-REGALOS.md) | Regalos, invitaciones y hospitalidad |
| [POL-CONFLICTOS.md](POL-CONFLICTOS.md) | Conflictos de interés |
| [POL-CANAL.md](POL-CANAL.md) | Canal interno de información |
| [POL-ACOSO.md](POL-ACOSO.md) | Prevención del acoso en el trabajo |

## Cómo escribir o corregir una política

Cada política es un archivo Markdown en esta carpeta, con el nombre de su identificador (`POL-NOMBRE.md`). El corpus debe tener entre dos y cinco políticas.

1. **Cabecera de metadatos** entre dos líneas `---`, al principio del archivo:

   ```yaml
   ---
   id: POL-NOMBRE          # igual que el nombre del archivo, en mayúsculas
   title: Título de la política
   version: "0.1"          # súbela cada vez que cambie el texto
   fictitious: true        # obligatorio: el corpus solo admite políticas ficticias
   owner: Función responsable
   ---
   ```

2. **Secciones numeradas** con un encabezado de nivel 2: `## 3 Regalos permitidos`. El número identifica la sección en las citas (`POL-REGALOS#3`), así que no debe repetirse dentro de la misma política. Si se reordenan secciones, conviene conservar los números de las que ya existen para no romper las citas de la evaluación.

3. **Texto de cada sección** en frases completas. El asistente cita frases literales, así que cada frase debe entenderse sola.

4. **Sin datos personales** ni nombres de organizaciones reales.

Para comprobar que el corpus es válido después de editarlo:

```bash
uv run pytest tests/test_assistant.py -q
```
