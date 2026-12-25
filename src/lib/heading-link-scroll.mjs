// The browser scrolls to the #heading in the URL before the Mermaid diagrams
// render. A diagram is usually much shorter than the source text it replaces,
// so the heading then moves up and the page ends too far down. Scroll to the
// heading again once every diagram above it has rendered.

const GIVE_UP_AFTER_MS = 10_000;
const USER_INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING

function headingInUrl({ document, location }) {
  try {
    return document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return null; // malformed percent-encoding
  }
}

export function scrollToHeadingAfterDiagrams(win) {
  // On reload and Back the browser restores the reader's own position.
  const [navigation] = win.performance.getEntriesByType('navigation');
  if (navigation && navigation.type !== 'navigate') return;

  const heading = headingInUrl(win);
  if (!heading) return;

  const diagramsAbove = [...win.document.querySelectorAll('pre.mermaid')].filter(
    (diagram) => diagram.compareDocumentPosition(heading) & FOLLOWING,
  );
  if (diagramsAbove.length === 0) return;

  const scrollToHeading = () => heading.scrollIntoView({ behavior: 'instant' });
  const stop = () => {
    observer.disconnect();
    win.clearTimeout(timer);
    for (const type of USER_INPUT_EVENTS) win.removeEventListener(type, stop);
  };
  const scrollIfRendered = () => {
    if (!diagramsAbove.every((diagram) => diagram.hasAttribute('data-processed'))) return;
    stop();
    scrollToHeading();
    // Chrome can still apply the last step of the smooth scroll it had started,
    // which lands after ours. Scroll again once that has happened.
    win.requestAnimationFrame(() => win.requestAnimationFrame(scrollToHeading));
  };

  const observer = new win.MutationObserver(scrollIfRendered);
  const timer = win.setTimeout(stop, GIVE_UP_AFTER_MS);
  for (const diagram of diagramsAbove) {
    observer.observe(diagram, { attributes: true, attributeFilter: ['data-processed'] });
  }
  // Never pull the page away from a reader who has started to move.
  for (const type of USER_INPUT_EVENTS) win.addEventListener(type, stop, { passive: true });

  scrollIfRendered();
}
