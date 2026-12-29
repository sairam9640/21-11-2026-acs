/* Runs before the page is drawn, so that the chosen look is there from the start */
try { if (localStorage.getItem('acs_theme') === 'dark') document.documentElement.classList.add('dark'); } catch (e) { /* the light look */ }
