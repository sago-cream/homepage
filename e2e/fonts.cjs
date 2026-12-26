// Next reads this URL map when starting the Playwright server, even with an empty font cache.
module.exports = {
    'https://fonts.googleapis.com/css2?family=Quicksand:wght@500;700&display=swap':
        '@font-face {font-family: Quicksand; src: local("Arial");}',
};
