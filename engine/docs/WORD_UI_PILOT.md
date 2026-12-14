# Révision Word dans le pilote NLP

Sur la refonte #51, le pilote DEV fabrique un DOCX simple fictif, passe par le lecteur Word existant et demande les candidats au worker local. L'aperçu textuel utilise des offsets UTF-16 validés, des sélections explicites et refuse les chevauchements. Les couleurs de statut suivent DESIGN.md. Aucun document client, aucune permission nouvelle, aucun export ni intégration au coffre livré. Le moteur de transformation Python avancé reste distinct.
