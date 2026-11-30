# Service IA — StockWise

Ce dossier contient la partie intelligence artificielle du projet : modèle, inférence, évaluation et API de détection d'anomalies.

## Modèle utilisé : Isolation Forest v3

Le modèle de production est `models/isolation_forest_v3.joblib`, avec sa configuration `models/inference_config_v3.json`. Les artefacts `isolation_forest.joblib` et `isolation_forest_v2.joblib` sont conservés pour comparaison ; l'API n'utilise que la version v3.

Un Isolation Forest est un ensemble d'arbres aléatoires qui isolent les observations : une anomalie nécessite peu de séparations pour être isolée, donc une profondeur moyenne plus faible qu'un point normal. Le modèle est entraîné uniquement sur le split `train` chronologique du jeu synthétique v3, sans utiliser les labels pendant l'entraînement.

Paramètres sauvegardés : `n_estimators=150`, `contamination=0.05`, `random_state=42`. La configuration et le modèle sauvegardé déclarent la même valeur de `contamination`.

## Features d'inférence

La configuration v3 définit exactement trois features numériques et aucune feature catégorielle. Elles sont toutes calculées de façon causale : seul l'historique strictement antérieur au mouvement courant est utilisé, jamais le futur ni les labels.

| Feature | Définition |
| --- | --- |
| `entity_movement_quantity_ratio_log` | `log(ratio)` où `ratio = quantity / médiane des 60 dernières quantités antérieures` pour le même couple produit/entrepôt et le même type de mouvement. Le ratio est plafonné à `10` et vaut `1` avant 5 mouvements antérieurs, donc le log vaut `0` pendant la phase de démarrage. |
| `entity_count_1h` | Nombre de mouvements antérieurs du même produit/entrepôt dans la fenêtre `[t - 60 min, t[`. Les mouvements ayant exactement le même horodatage ne sont pas comptés comme antérieurs. |
| `entity_hour_tail_score` | Écart circulaire entre l'heure courante et l'heure moyenne historique du même produit/entrepôt : `0.5 * (1 - cos(delta))`, dans `[0, 1]`. Vaut `0` sans historique exploitable. |

Ces features sont construites dans `features.py` et partagées entre la génération du jeu de données et l'API, afin que l'entraînement et l'inférence utilisent exactement la même définition.

## Score, seuil et décision

`main.py` calcule :

```text
score = -model.decision_function(X)
is_anomaly = score >= threshold
```

`decision_function` de scikit-learn renvoie une valeur plus grande pour les points normaux. On prend donc son opposé : **un score plus élevé signifie plus anomalique**. Ce score n'est pas une probabilité.

Le seuil est `0.01873892275837057`, stocké dans `inference_config_v3.json`. Il a été sélectionné uniquement sur le split de validation : maximisation du F1, puis moins d'alertes en cas d'égalité, puis seuil le plus élevé. Le test n'a servi qu'à l'évaluation finale. L'API utilise le seuil de la configuration et non `model.predict`, ce qui rend la décision explicable et stable.

## Flux d'inférence complet

1. NestJS récupère jusqu'à 500 mouvements antérieurs du même produit/entrepôt, triés du plus récent au plus ancien.
2. Le service `AnomalyDetectionService` envoie `POST /predict` avec le mouvement courant et cet historique, au format snake_case (`product_id`, `warehouse_id`, `timestamp` ISO).
3. FastAPI trie l'historique, construit les trois features à partir de la configuration, charge le modèle v3 une seule fois par processus et calcule le score.
4. La réponse contient `score`, `threshold`, `is_anomaly` et `model_version`.
5. NestJS valide le type de chaque champ. Si `is_anomaly` est vrai, il crée ou met à jour une ligne `Alert` liée au mouvement avec le score, le seuil et la version du modèle.
6. La requête vers l'IA est limitée à 3 secondes. En cas d'indisponibilité, de statut HTTP d'erreur ou de réponse invalide, le mouvement reste validé et aucune alerte n'est créée.

Avec `docker-compose`, le backend utilise `http://ai:8000` et l'hôte expose le service sur `http://localhost:8011` (valeur configurée dans `backend/.env`). Si FastAPI est lancé directement avec `uvicorn` sur le port `8000`, le défaut du code est `http://localhost:8000`.

## Endpoints FastAPI

- `GET /` : message d'accueil.
- `GET /health` : `status`, `service`, `model_version` et `threshold` actifs.
- `POST /predict` : corps `{ "movement": {...}, "history": [...] }`. `history` peut être vide. Les types de mouvement acceptés sont `IN`, `OUT`, `TRANSFER`, `RETURN_CLIENT`, `RETURN_SUPPLIER` et `CORRECTION` ; `quantity` doit être strictement positif et les horodatages doivent être valides. Une entrée invalide renvoie `422`.

Réponse attendue :

```json
{
  "score": 0.0375,
  "threshold": 0.01873892275837057,
  "is_anomaly": true,
  "model_version": "v3"
}
```

## Réentraîner le modèle v3

`train_ifc_v3.py` reconstruit le modèle de production à partir de `data/ifc_synthetic_dataset_v3.csv` et de `inference_config_v3.json`. Il entraîne uniquement sur le split `train`, sélectionne le seuil sur `validation`, puis évalue sur `test`. Par défaut, le modèle n'est pas écrit :

```bash
python train_ifc_v3.py
```

Pour régénérer `models/isolation_forest_v3.joblib` :

```bash
python train_ifc_v3.py --save-model
```

Le script reproduit le seuil `0.01873892275837057`, les métriques de test et le SHA256 du modèle v3 versionné.

## Évaluation

`evaluate_v3.py` recalcule les métriques de test à partir du modèle sauvegardé, de la configuration et de `data/ifc_synthetic_dataset_v3.csv`, sans réentraînement et sans écriture de fichier :

```bash
python evaluate_v3.py
```

Résultats attendus sur les 845 lignes du split `test` :

| Métrique | Valeur |
| --- | --- |
| TP / FP / FN / TN | 32 / 7 / 7 / 799 |
| Precision | 0.8205 |
| Recall | 0.8205 |
| F1 | 0.8205 |
| FPR | 0.0087 |
| Alert rate | 0.0462 |
| Average Precision | 0.8890 |

Rappel par catégorie : `timing` 0.90, `frequency` 0.70, `combined` 1.00, `quantity` 0.57. Les effectifs par catégorie sont petits, ces valeurs sont donc indicatives.

## Lancer en local

```bash
cd ai-service
python -m venv .venv
```

Windows :

```powershell
.venv\Scripts\activate
```

macOS / Linux :

```bash
source .venv/bin/activate
```

Puis :

```bash
pip install -r requirements.txt -r requirements-dev.txt
uvicorn main:app --reload --port 8000
```

Tests :

```bash
pytest -q
```

La suite couvre les features causales, la génération de données, l'évaluation, le contrat du modèle v3, les endpoints HTTP et les cas d'entrée invalides.

Documentation interactive de l'API : http://localhost:8000/docs.
