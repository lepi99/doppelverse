import Head from 'next/head';
import App from '../src/App.jsx';

const DESCRIPTION = 'Find and vote on celebrity and thematic look-alikes. Create your own doppel or suggest a match for the community.';

export default function Home() {
  return (
    <>
      <Head>
        <title>Doppelverse – Celebrity &amp; thematic look-alike matches</title>
        <meta name="description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Doppelverse" />
        <meta property="og:title" content="Doppelverse – Celebrity & thematic look-alike matches" />
        <meta property="og:description" content={DESCRIPTION} />
        <meta name="twitter:card" content="summary" />
      </Head>
      <App />
    </>
  );
}
