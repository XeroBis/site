# TODO :


évol :

1. way to select multiple tags, clear al

pages pour folder et tags ?

2. optimiser bundle frontend

Replace heavy libraries:
moment.js → dayjs
lodash → lodash-es (tree-shakable)
Enable production optimizations:


3. UX/UI pour les dossiers de notes et tags

1. Génération de workout par IA

2. Image/Gif for each equipment, quel taille ?

3. Image/gif for each exercice

6. filtre page de template

7. dark mode



# certbot renewal :
# TLS now terminates at the shared edge proxy (/home/alan/dev/vps-edge), not this
# repo's nginx container — reload that stack's nginx after renewal, not this one's.

certbot renew && docker compose -f /home/alan/dev/vps-edge/docker-compose.yml exec nginx nginx -s reload


certbot certonly \
  -d alanbignon.com \
  -d www.alanbignon.com \
  -d alanbignon.fr \
  -d www.alanbignon.fr

certbot certonly -d cards.alanbignon.com   # pokemon_cards, see vps-edge/nginx.conf


# Make a user admin :

```bash
docker exec workout-postgres-1 psql -U workout -d workout -c "UPDATE users SET is_admin = true WHERE email = 'test@test.com';"

# update a user's pseudo (replace id and pseudo value as needed)
docker exec site-backend-1 uv run python -c "from database import get_db; from models import User; db = next(get_db()); u = db.query(User).filter(User.id == 1).first(); u.pseudo = 'Alan'; db.commit()"

# check current alembic revision on prod
docker exec site-backend-1 uv run python -c "from database import engine; from sqlalchemy import text; conn = engine.connect(); print(conn.execute(text('SELECT * FROM alembic_version')).fetchall())"
```

docker exec site-backend-1 uv run alembic upgrade head  