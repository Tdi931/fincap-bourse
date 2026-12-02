# Fincap Bourse

Web-app pour suivre ses investissements en actions et ETF, analyser des valeurs, planifier et apprendre la bourse.
Même projet Supabase que Fincap : le même compte fonctionne dans les deux apps.

## Mise en ligne (une seule fois)

1. **GitHub** : crée un dépôt public `fincap-bourse` sur le compte Tdi931, puis « Add file › Upload files » et dépose tout le contenu de ce dossier.
   Ensuite *Settings › Pages › Branch : main / root › Save*. L'app sera sur https://tdi931.github.io/fincap-bourse/
2. **Base de données** : Supabase › SQL Editor › New query › colle `supabase/schema.sql` › Run.
3. **Cours de bourse** : Supabase › Edge Functions › Deploy a new function › Via Editor.
   Nom : `cours`, colle `supabase/functions/cours/index.ts`, déploie.
   Puis dans les réglages de la fonction, désactive **Verify JWT** (« Enforce JWT verification »).
4. **Connexion** : Supabase › Authentication › URL Configuration › Redirect URLs › ajoute `https://tdi931.github.io/fincap-bourse/`.
5. Sur l'iPhone : ouvre l'adresse dans Safari › Partager › « Sur l'écran d'accueil ».

Vérification : dans l'app, Réglages › « Tester la connexion aux cours ».

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `manifest.json`, `sw.js`, `icon-*.png` : installation sur l'écran d'accueil
- `supabase/schema.sql` : table `bourse` (un document par utilisateur, protégé par RLS)
- `supabase/functions/cours/index.ts` : relais vers les cours Yahoo Finance
