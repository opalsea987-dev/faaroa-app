# Faaroa Cruise — planning des sorties

PWA statique (sans build) servie par GitHub Pages, données chez Supabase.
Ouvrir `index.html`, ou servir le dossier (`python3 -m http.server`).

- Schéma de référence : `../schema-v2.sql`
- Déploiement : `sh ../push.sh`
- Icônes : `python3 tools/gen_icons.py` (PNG pur Python, aucune dépendance)
- Service worker `sw.js` : ne met en cache que la coquille (jamais les données Supabase)
