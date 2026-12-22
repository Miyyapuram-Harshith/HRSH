export default function Privacy() {
  return (
    <article className="max-w-2xl mx-auto py-10 space-y-5 leading-relaxed">
      <h1 className="text-3xl font-black">Your privacy</h1>
      <p>Pick a made-up name. People in your room can see that name and your game activity. Keep personal details out of room names and game answers.</p>
      <h2 className="font-bold">On this device</h2>
      <p>Your browser remembers your random player ID, nickname, favorites, settings and play history. Clearing site data removes this local profile. We have no sign-in to recover it on another device.</p>
      <h2 className="font-bold">Online</h2>
      <p>Cloudflare D1 stores your player ID, nickname, timestamps, scores, progress and multiplayer results. Room settings and match details are also stored. Changing your nickname updates your profile when online. Clearing browser data does not erase server records.</p>
      <p>The site loads Google Fonts and Google advertising scripts. These can send device and network information to Google. See <a className="underline" href="https://policies.google.com/technologies/partner-sites">how Google uses data</a>.</p>
      <a href="/" className="inline-block font-bold underline">Back to the arcade</a>
    </article>
  )
}
