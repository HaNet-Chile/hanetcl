// How the root HTML holds the app on the web: the empty block that keeps the
// page a little taller than the window and their CSS (in app/+html.tsx).
// Every screen scrolls inside its own list, like the Feed: lending a list's
// scroll to the page (so phone browsers would shrink their bars) made the
// finger stick and lose momentum, and was removed on 2026-12-10. Apart so the
// root HTML doesn't import the app.

export const DOCUMENT_SCROLL_SPACER = 'hn-document-spacer';

export const DOCUMENT_SCROLL_CSS = [
  // The app always covers the whole window. With height:100% an iPhone's
  // home-screen app (translucent status bar) came out a status bar short,
  // leaving an empty band at the bottom; in the browser it also spans what
  // the bars uncover once they shrink.
  '#root{position:fixed;top:0;left:0;right:0;bottom:0;height:auto;}',
  // The page is the same on every screen, whether or not one lends its list
  // to the page's scroll: on an iPhone's home screen the window measured
  // differently in each case, so between screens the app ended a band short
  // of the bottom and the tab bar jumped.
  // The page itself never stretches: with overflow visible, the iPhone let
  // the finger pull the whole app (tab bar included) and it sprang back.
  'html,body{height:auto;min-height:100%;overflow:visible;overscroll-behavior:none;}',
  // The empty block is always there and the page is always a little taller
  // than the window: on an iPhone's home screen the window only reached the
  // bottom on screens whose page was taller (Inicio, Perfil and
  // Configuraciones, which lend it their long lists). Elsewhere the app ended
  // a band short and the tab bar sat higher.
  // (Only on touch screens: on a computer the extra pixel would show a scroll bar.)
  `#${DOCUMENT_SCROLL_SPACER}{width:1px;pointer-events:none;}`,
  `@media (pointer:coarse){#${DOCUMENT_SCROLL_SPACER}{height:calc(100vh + 1px);}}`,
].join('');

// Lo que hace que la web se sienta app en el teléfono (React Native Web ya
// quita el destello al tocar y la espera del doble toque).
export const MOBILE_NATIVE_CSS = [
  // Safari del iPhone acerca la página al tocar un campo de menos de 16 px y
  // no la devuelve. Varios campos van en 13–15 px (el buscador de la barra,
  // las opciones de una encuesta, el código de 4 dígitos y el de un Hall, que
  // no traen tamaño): con dedo, todos a 16.
  '@media (pointer:coarse){input,textarea,select{font-size:16px!important;}}',
  // Mantener el dedo en un botón seleccionaba su texto o abría el menú de
  // copiar. Solo en los controles: el texto de los anuncios y del Feed sigue
  // seleccionable (los que piden selectable lo vuelven a encender).
  '@media (pointer:coarse){[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],div[tabindex="0"]{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}}',
].join('');
