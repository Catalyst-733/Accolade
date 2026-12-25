// The topics Accolade starts with. Chrome has nine group colours, so there are
// nine topics, one for each.

export const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

const list = (text) => text.trim().split(/\s+/);

export const TOPICS = [
  { id: 'code', name: 'Code', color: 'blue', sites: list(`
    github.com gitlab.* git.* bitbucket.org codeberg.org stackoverflow.com stackexchange.com superuser.com
    developer.mozilla.org npmjs.com pypi.org crates.io docs.rs go.dev python.org rust-lang.org nodejs.org react.dev
    cplusplus.com readthedocs.io kernel.org gnu.org archlinux.org nixos.org postgresql.org tailwindcss.com jetbrains.com
    man7.org cppreference.com godbolt.org codepen.io codesandbox.io stackblitz.com replit.com jsfiddle.net
    vercel.com netlify.com docker.com kubernetes.io leetcode.com hackerrank.com codeforces.com codewars.com
    codingame.com adventofcode.com projecteuler.net geeksforgeeks.org w3schools.com regex101.com dev.to learn.microsoft.com developer.apple.com developer.android.com
    developer.chrome.com console.cloud.google.com aws.amazon.com portal.azure.com colab.research.google.com
    kaggle.com huggingface.co postman.com sentry.io localhost 127.0.0.1`) },
  { id: 'study', name: 'Study', color: 'green', sites: list(`
    moodle.* canvas.* instructure.com blackboard.com classroom.google.com wikipedia.org wikiversity.org wiktionary.org
    khanacademy.org coursera.org edx.org udemy.com openclassrooms.com brilliant.org codecademy.com quizlet.com
    ankiweb.net duolingo.com overleaf.com wolframalpha.com geogebra.org desmos.com symbolab.com scholar.google.com
    arxiv.org hal.science jstor.org researchgate.net sciencedirect.com springer.com academia.edu zotero.org
    studocu.com wordreference.com reverso.net linguee.* larousse.fr britannica.com bibmath.net parcoursup.fr`) },
  { id: 'work', name: 'Work', color: 'cyan', sites: list(`
    mail.google.com docs.google.com drive.google.com calendar.google.com meet.google.com keep.google.com chat.google.com
    outlook.live.com outlook.office.com outlook.office365.com office.com sharepoint.com onedrive.live.com
    teams.microsoft.com teams.live.com notion.com notion.so slack.com zoom.us trello.com asana.com monday.com clickup.com
    linear.app atlassian.net jira.* confluence.* todoist.com airtable.com miro.com figma.com canva.com dropbox.com
    proton.me evernote.com chatgpt.com claude.ai gemini.google.com perplexity.ai copilot.microsoft.com
    chat.mistral.ai deepl.com translate.google.com grammarly.com wetransfer.com`) },
  { id: 'video', name: 'Video', color: 'red', sites: list(`
    youtube.com youtu.be twitch.tv netflix.com disneyplus.com primevideo.com max.com hbomax.com hulu.com
    tv.apple.com crunchyroll.com animationdigitalnetwork.com vimeo.com dailymotion.com kick.com arte.tv france.tv tf1.fr m6.fr canalplus.com
    molotov.tv plex.tv imdb.com allocine.fr letterboxd.com`) },
  { id: 'music', name: 'Music', color: 'orange', sites: list(`
    spotify.com soundcloud.com deezer.com music.youtube.com music.apple.com music.amazon.* tidal.com qobuz.com
    bandcamp.com genius.com last.fm discogs.com ultimate-guitar.com musescore.com radiofrance.fr podcasts.apple.com`) },
  { id: 'social', name: 'Social', color: 'pink', sites: list(`
    reddit.com x.com twitter.com facebook.com messenger.com instagram.com threads.com threads.net tiktok.com
    snapchat.com pinterest.* discord.com whatsapp.com telegram.org linkedin.com bsky.app mastodon.social
    tumblr.com quora.com`) },
  { id: 'shopping', name: 'Shopping', color: 'yellow', sites: list(`
    amazon.* ebay.* etsy.com ikea.com aliexpress.* temu.com shein.com zalando.* asos.com vinted.* leboncoin.fr
    fnac.com darty.com cdiscount.com boulanger.com ldlc.com materiel.net topachat.com sephora.* backmarket.* decathlon.* leroymerlin.fr carrefour.fr
    auchan.fr dealabs.com rakuten.* zara.com hm.com uniqlo.com nike.com adidas.* walmart.com target.com bestbuy.com
    costco.com homedepot.com wayfair.com argos.co.uk`) },
  { id: 'travel', name: 'Travel', color: 'purple', sites: list(`
    google.*/maps maps.google.* google.*/travel maps.apple.com openstreetmap.org waze.com citymapper.com airbnb.*
    booking.com tripadvisor.* expedia.* kayak.* skyscanner.* hotels.com hostelworld.com agoda.com vrbo.com abritel.fr
    sncf-connect.com thetrainline.com trainline.* eurostar.com blablacar.* flixbus.* omio.* rome2rio.com ryanair.com
    easyjet.com airfrance.* lufthansa.com ratp.fr iledefrance-mobilites.fr uber.com lonelyplanet.com`) },
  { id: 'reading', name: 'Reading', color: 'grey', sites: list(`
    medium.com substack.com news.ycombinator.com news.google.com feedly.com nytimes.com washingtonpost.com wsj.com
    theguardian.com bbc.com bbc.co.uk cnn.com reuters.com apnews.com ft.com economist.com bloomberg.com politico.*
    theatlantic.com newyorker.com aljazeera.com theverge.com arstechnica.com wired.com techcrunch.com lemonde.fr
    lefigaro.fr liberation.fr leparisien.fr lesechos.fr lequipe.fr mediapart.fr francetvinfo.fr franceinfo.fr
    20minutes.fr ouest-france.fr bfmtv.com courrierinternational.com numerama.com clubic.com frandroid.com elpais.com spiegel.de goodreads.com`) },
];

// Search pages, sign-in pages and shortened links are only on the way to somewhere
// else. A tab showing one stays where it is, so it does not jump out of its group
// and back.
export const NEUTRAL = list(`
  google.* bing.com duckduckgo.com qwant.com ecosia.org startpage.com search.brave.com kagi.com yandex.* baidu.com
  accounts.* login.* signin.* auth.* sso.* cas.* idp.* auth0.com okta.com appleid.apple.com
  t.co bit.ly tinyurl.com lnkd.in l.facebook.com lm.facebook.com l.instagram.com out.reddit.com youtube.com/redirect`);
