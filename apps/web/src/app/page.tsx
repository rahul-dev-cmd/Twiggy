import { CITIES } from '@twiggy/shared';

export default function HomePage() {
  return (
    <main
      style={{ maxWidth: 640, margin: '4rem auto', padding: '0 1rem', fontFamily: 'system-ui' }}
    >
      <h1>Twiggy Genie</h1>
      <p>
        Scaffold ready. Serving {CITIES.length} cities: {CITIES.join(', ')}.
      </p>
    </main>
  );
}
