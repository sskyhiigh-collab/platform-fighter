// The player's username: the main menu's box above the room code, kept between visits. Arena shows it in the score
// line and the kill feed (Training and online); online it goes to the lobby, the name tags over fighters and the result.
const el = document.getElementById('userName'), KEY = 'rbr.username';
export const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
try { el.value = localStorage.getItem(KEY) || ''; } catch (e) {}
el.addEventListener('input', () => { try { localStorage.setItem(KEY, cleanName(el.value)); } catch (e) {} });
el.addEventListener('keydown', e => e.stopPropagation());
export const myName = () => cleanName(el.value);
