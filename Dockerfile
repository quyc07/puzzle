FROM nginx:latest

COPY index.html /usr/share/nginx/html/
COPY maze.html /usr/share/nginx/html/
COPY puzzle.html /usr/share/nginx/html/
COPY styles.css /usr/share/nginx/html/
COPY src/ /usr/share/nginx/html/src/
COPY assets/ /usr/share/nginx/html/assets/

EXPOSE 80
