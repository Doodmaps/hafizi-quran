HAFIZI QURAN READER

Files:
- index.html
- style.css
- script.js

IMPORTANT:
Put your own Quran PDF in this same folder and name it exactly:
quran.pdf

Run the folder using VS Code Live Server (or another local HTTP server).
Do not open index.html by double-clicking it, because browsers block fetch()
of local PDF files from file:// pages.

The app automatically loads ./quran.pdf. There is no PDF upload or selection
button. Page progress is stored in this browser using localStorage.
