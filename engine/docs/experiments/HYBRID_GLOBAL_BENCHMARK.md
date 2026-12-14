# Benchmark du moteur hybride réel

Le benchmark utilise directement build_hybrid (règles, Presidio métier et GLiNER ONNX FP32), charge les modèles une fois et compare avec les règles seules sur les holdouts gelés v1, v2, long-contexte et extensions A/B. Mesure initialisation, RSS échantillonnée, précision, rappel, couverture et faux positifs. Les résultats restent distincts par corpus; CamemBERT et les autres unions restent dans le comparatif de laboratoire existant. Pas de mesure IPC, ni confidentialité en production, ni réglage sur holdout public.
