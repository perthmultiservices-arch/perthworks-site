# Standard téléphonique (V5) — première version

État au 20/12/2026 : **code prêt, jamais testé sur un vrai appel.** Le standard ne doit pas être considéré comme opérationnel tant qu'un premier appel réel n'a pas abouti. Aucun numéro n'a été acheté, aucune dépense engagée.

## Ce qui est fait

| Fonction | Où | Vérifié |
|---|---|---|
| Réception d'appel : webhook `realtime.call.incoming`, signature vérifiée, doublons ignorés | `src/app/api/telephony/webhook` | tests (signature) + curl (503 / 400 / 200) |
| Choix de la secrétaire selon le numéro composé, séparation stricte des entreprises | `src/lib/telephony/agent.ts` | tests |
| Refus propre : standard coupé, secrétaire désactivée, arrêt d'urgence ou plafond atteint, fermé + « ne pas décrocher », trop d'appels du même numéro, trop d'appels simultanés | webhook | relu, pas testé en réel |
| Conversation vocale (OpenAI Realtime par SIP) : consignes, voix, langues, procédure, horaires, zone | `src/lib/server/telephony/openai-sip.ts` | relu, pas testé en réel |
| Qualification et compte rendu (outil `enregistrer_demande`), vérification de zone, fin d'appel, durée maximale | idem | simulateur texte |
| Transfert vers un humain (outil + bouton « Reprise humaine »), raccrochage depuis l'appli | idem + `/api/telephony` | relu, pas testé en réel |
| Journal des appels (Redis, clés séparées), coût estimé, conservation limitée | `src/lib/server/telephony/calls.ts` | relu |
| Création CRM : nouvelle fiche prospect + tâche de rappel, jamais fusionnée sur le seul numéro appelant | écran Standard | tests + navigateur |
| Créateur de secrétaires (toutes les options du cahier des charges, désactivée par défaut) | écran Standard → Secrétaires | navigateur |
| Appel test écrit avec 7 profils d'appelants et note sur 100 par règles fixes | écran Standard → Appel test | navigateur (mode démo) |
| Tableau de bord : appels, en cours, manqués, transférés, urgences, qualifiés, à traiter, durée et coût moyens ; coupure immédiate | écran Standard | navigateur |

## Configuration (à faire par le patron, rien n'est acheté par l'appli)

1. **Upstash Redis** branché (obligatoire : la configuration des secrétaires et le journal des appels y sont lus par le serveur).
2. Console OpenAI → **Webhooks** : URL `https://<votre-domaine>/api/telephony/webhook`, événement `realtime.call.incoming`. Copier le secret dans `OPENAI_WEBHOOK_SECRET`.
3. `OPENAI_PROJECT_ID=proj_…` (le projet qui porte la clé `OPENAI_API_KEY`).
4. Opérateur SIP (ex. **Twilio Elastic SIP Trunking**) : créer un trunk, « Origination URI » = `sip:proj_…@sip.api.openai.com;transport=tls`. Rattacher un numéro (achat à faire vous-même, après accord).
5. Dans l'appli : écran **Standard → Secrétaires**, ajouter le numéro, un numéro de transfert, les horaires, puis activer.
6. Passer un appel réel, vérifier la fiche dans le tableau de bord, tester « Reprise humaine » et « Couper le standard ».

Variables : voir la section 7 de `.env.example`.

## API vérifiées (documentation OpenAI, décembre 2026)

- Adresse SIP `sip:$PROJECT_ID@sip.api.openai.com;transport=tls`, webhook `realtime.call.incoming` (`data.call_id`, `data.sip_headers`).
- `POST /v1/realtime/calls/{call_id}/accept | reject | refer | hangup`, canal de suivi `wss://api.openai.com/v1/realtime?call_id=…`.
- Signature au format « Standard Webhooks » (`webhook-id`, `webhook-timestamp`, `webhook-signature`), tolérance 5 minutes.

### Points à valider au premier appel réel

- Noms exacts de deux événements non confirmés par la documentation : transcription de l'appelant (`conversation.item.input_audio_transcription.completed`) et fin d'arguments d'outil (`response.function_call_arguments.done`). Le code lit aussi les appels d'outils dans `response.done` par sécurité.
- Le transfert `refer` vers un numéro `tel:+…` dépend de l'opérateur (Twilio doit autoriser le transfert sur le trunk).
- Le prix par minute n'est pas publié de façon fixe : renseigner `PHONE_COST_PER_MINUTE_USD` avec le tarif constaté.

## Limites connues

- **Durée de suivi** : sur Vercel, la fonction qui suit l'appel tient au plus 800 s (≈ 13 min). Au-delà, l'appel continue chez OpenAI mais n'est plus suivi (noté « Suivi interrompu » dans la fiche). Durée maximale conseillée : 10 min.
- Aucun enregistrement audio (désactivé par conception) ; seules les transcriptions texte sont gardées, `PHONE_RETENTION_DAYS` jours.
- Les en-têtes SIP « From » ne prouvent jamais l'identité : aucune information client n'est donnée au téléphone.

## Pas encore fait (et pourquoi)

| Demande V5 | Raison |
|---|---|
| Appels sortants / commercial téléphonique | Désactivés par défaut comme demandé ; demandent un cadre de consentement (Bloctel en France, Do Not Call Register en Australie) et un accord explicite. |
| Prise de rendez-vous Google Calendar | Accès Google (module A) pas encore branché. La secrétaire note un créneau souhaité, sans rien réserver. |
| SMS, WhatsApp, e-mail de suivi, notifications push | Aucun service d'envoi configuré ; rien n'est envoyé sans accord. |
| Traduction en direct entre deux personnes | Non commencé ; la secrétaire parle déjà la langue de l'appelant. |
| Centre de communication unifié (e-mail, messageries) | Dépend des connecteurs ci-dessus. |
| Commercialisation du standard à des clients | Après validation en réel sur vos propres entreprises. |
