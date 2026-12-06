// CineMatch JavaScript — TMDB + Firebase + Advanced Filters
// Paste your existing TMDB key below. Regenerate it if it has been shared publicly.
const API_KEY = "56d6e15266e5f7bac879f7ee7ecf9553";
const OMDB_API_KEY = "278c6e1e";

const API_URL = "https://api.themoviedb.org/3";
const IMAGE_URL = "https://image.tmdb.org/t/p/w500";
const PROFILE_URL = "https://image.tmdb.org/t/p/w185";
const PLACEHOLDER = "https://placehold.co/300x450/102522/ffffff?text=No+Poster";

let currentMovieRequest = 0;
let currentDetailsRequest = 0;
let currentMovieList = [];
let auth = null;
let db = null;
let currentQuestion = 0;
let gameScore = 0;
let gameAnswered = false;
let filterRequestId = 0;
let detailReturnTarget = "movies";

const firebaseConfig = {
  apiKey: "AIzaSyCyMC0qRRtHVfkmNhxN_w1coWmdi5vi680",
  authDomain: "cinematch-82e08.firebaseapp.com",
  projectId: "cinematch-82e08",
  storageBucket: "cinematch-82e08.firebasestorage.app",
  messagingSenderId: "262139517198",
  appId: "1:262139517198:web:73e5640d6a099b33cc9f5f",
  measurementId: "G-YWYP1ZW46T"
};

function byId(id) { return document.getElementById(id); }
function safeText(value, fallback = "") { return value == null || value === "" ? fallback : String(value); }

async function tmdb(path) {
  if (!API_KEY || API_KEY === "PASTE_YOUR_TMDB_API_KEY_HERE") {
    throw new Error("Add your TMDB API key in the API_KEY constant at the top of script.js.");
  }
  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(`${API_URL}${path}${separator}api_key=${encodeURIComponent(API_KEY)}`);
  if (!response.ok) throw new Error(`TMDB request failed (${response.status})`);
  return response.json();
}

// Build a movie-specific accent from the selected movie artwork.
async function getMovieArtworkPalette(movie) {
  const imagePath = movie.backdrop_path || movie.poster_path;
  if (imagePath) {
    try {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = `https://image.tmdb.org/t/p/w300${imagePath}`;
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 24; canvas.height = 24;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0, 24, 24);
      const pixels = context.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2];
        const brightness = (red + green + blue) / 3;
        if (brightness > 24 && brightness < 238) { r += red; g += green; b += blue; count++; }
      }
      if (count) {
        r = Math.round(r / count); g = Math.round(g / count); b = Math.round(b / count);
        const accent = `rgb(${r}, ${g}, ${b})`;
        const deep = `rgb(${Math.round(r * .16)}, ${Math.round(g * .16)}, ${Math.round(b * .20)})`;
        return { accent, deep };
      }
    } catch (error) {
      console.info("Artwork palette sampling unavailable; using a genre-based theme.");
    }
  }
  const genreIds = (movie.genres || []).map(g => g.id);
  if (genreIds.includes(27) || genreIds.includes(53)) return { accent: "#d94b58", deep: "#260d19" };
  if (genreIds.includes(10749)) return { accent: "#e78acb", deep: "#28132d" };
  if (genreIds.includes(878) || genreIds.includes(14)) return { accent: "#65eaff", deep: "#101b3b" };
  if (genreIds.includes(28) || genreIds.includes(12)) return { accent: "#ff9b55", deep: "#30170e" };
  return { accent: "#a78bfa", deep: "#17132e" };
}

function applyMovieTheme(details, palette) {
  details.style.setProperty("--movie-accent", palette.accent);
  details.style.setProperty("--movie-deep", palette.deep);
  details.classList.add("movie-personal-theme");
}
function resetMovieTheme(details) {
  details.classList.remove("movie-personal-theme");
  details.style.removeProperty("--movie-accent");
  details.style.removeProperty("--movie-deep");
}

function openMovieInNewTab(movieId) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("movie", String(movieId));
  window.open(url.toString(), "_blank", "noopener");
}

function makeMovieCard(movie, options = {}) {
  const card = document.createElement("article");
  card.className = options.discovery ? "discovery-card" : "movie-card";
  const poster = document.createElement("img");
  poster.src = movie.poster_path ? IMAGE_URL + movie.poster_path : PLACEHOLDER;
  poster.alt = `${safeText(movie.title, "Movie")} poster`;
  poster.loading = "lazy";
  card.appendChild(poster);
  const title = document.createElement("h3");
  title.textContent = safeText(movie.title, "Untitled");
  card.appendChild(title);
  const rating = document.createElement("p");
  rating.textContent = `⭐ ${Number(movie.vote_average || 0).toFixed(1)}/10`;
  card.appendChild(rating);
  if (movie.release_date) {
    const date = document.createElement("p");
    date.textContent = `📅 ${movie.release_date}`;
    card.appendChild(date);
  }
  if (options.actions !== false) {
    const fav = document.createElement("button");
    fav.type = "button"; fav.textContent = "❤️ Add to Favorites";
    fav.onclick = event => { event.stopPropagation(); window.addToFavorites(movie); };
    card.appendChild(fav);
    const watch = document.createElement("button");
    watch.type = "button"; watch.textContent = "📌 Add to Watchlist";
    watch.onclick = event => { event.stopPropagation(); window.addToWatchlist(movie); };
    card.appendChild(watch);
  }
  const details = document.createElement("button");
  details.type = "button"; details.textContent = "View Details";
  details.onclick = event => { event.stopPropagation(); showMovieDetails(movie.id); };
  card.appendChild(details);
  card.addEventListener("click", event => {
    if (event.target === card || event.target === poster || event.target === title) showMovieDetails(movie.id);
  });
  return card;
}

async function loadMovies(query = "") {
  const container = byId("movies"), details = byId("movie-details");
  if (!container || !details) return;
  const requestId = ++currentMovieRequest;
  currentDetailsRequest++;
  details.hidden = true; details.innerHTML = "";
  container.hidden = false; container.style.display = "grid";
  container.innerHTML = "<p>Loading movies...</p>";
  try {
    const endpoint = query.trim() ? `/search/movie?query=${encodeURIComponent(query.trim())}` : "/movie/popular";
    const data = await tmdb(endpoint);
    if (requestId !== currentMovieRequest) return;
    currentMovieList = data.results || [];
    container.innerHTML = "";
    if (!currentMovieList.length) { container.textContent = "No movies found. Try another search."; return; }
    currentMovieList.forEach(movie => container.appendChild(makeMovieCard(movie)));
  } catch (error) {
    if (requestId !== currentMovieRequest) return;
    console.error("Movie loading error:", error);
    container.textContent = `Unable to load movies: ${error.message}`;
  }
}
function searchMovie() { const input = byId("search"); loadMovies(input ? input.value : ""); }

async function showMovieDetails(movieId, standaloneTab = false) {
  const details = byId("movie-details"), movies = byId("movies");
  if (!details || !movies) return;
  if (!byId("filterPage").hidden) {
    detailReturnTarget = "filters";
    closeFilterPage();
  } else if (detailReturnTarget !== "filters") detailReturnTarget = "movies";
  const requestId = ++currentDetailsRequest;
  currentMovieRequest++;
  const main = byId("mainContent");
  if (main) {
    main.hidden = false;
    Array.from(main.children).forEach(child => {
      if (child !== details) child.hidden = true;
    });
  }
  details.hidden = false; details.style.display = "block";
  details.innerHTML = "<p class='loading-message'>Loading movie details...</p>";
  window.scrollTo({ top: 0, behavior: "smooth" });
  try {
    const [movie, credits, videos, externalIds] = await Promise.all([
      tmdb(`/movie/${movieId}?language=en-US`),
      tmdb(`/movie/${movieId}/credits`),
      tmdb(`/movie/${movieId}/videos`),
      tmdb(`/movie/${movieId}/external_ids`)
    ]);
    if (requestId !== currentDetailsRequest) return;
    const moviePalette = await getMovieArtworkPalette(movie);
    if (requestId !== currentDetailsRequest) return;
    applyMovieTheme(details, moviePalette);
    let externalRatings = null;
    if (OMDB_API_KEY && OMDB_API_KEY !== "PASTE_YOUR_OMDB_API_KEY_HERE" && externalIds.imdb_id) {
      try {
        const ratingResponse = await fetch(`https://www.omdbapi.com/?i=${encodeURIComponent(externalIds.imdb_id)}&apikey=${encodeURIComponent(OMDB_API_KEY)}`);
        if (ratingResponse.ok) {
          const ratingData = await ratingResponse.json();
          if (ratingData.Response === "True") externalRatings = ratingData;
        }
      } catch (ratingError) { console.warn("External ratings unavailable:", ratingError); }
    }
    const director = (credits.crew || []).find(p => p.job === "Director");
    const writers = (credits.crew || []).filter(p => ["Writer", "Screenplay", "Story"].includes(p.job)).map(p => p.name);
    const trailer = (videos.results || []).find(v => v.site === "YouTube" && v.type === "Trailer" && v.official) || (videos.results || []).find(v => v.site === "YouTube" && v.type === "Trailer");
    details.innerHTML = "";
    const back = document.createElement("button");
    back.className = "cinema-back-button"; back.textContent = "← Back";
    back.onclick = () => {
      if (standaloneTab) { window.location.href = window.location.pathname; return; }
      resetMovieTheme(details);
      details.hidden = true; details.innerHTML = ""; details.style.display = "none";
      const main = byId("mainContent");
      if (main) Array.from(main.children).forEach(child => { child.hidden = false; });
      if (detailReturnTarget === "filters") { openFilterPage(); }
      else { window.scrollTo({ top: 0, behavior: "smooth" }); }
    };
    details.appendChild(back);
    const hero = document.createElement("div"); hero.className = "cinema-hero";
    if (movie.backdrop_path) hero.style.backgroundImage = `linear-gradient(90deg,rgba(3,15,15,.94),rgba(3,15,15,.55)),url("https://image.tmdb.org/t/p/original${movie.backdrop_path}")`;
    const heroContent = document.createElement("div"); heroContent.className = "cinema-hero-content";
    const poster = document.createElement("img"); poster.className = "cinema-main-poster"; poster.src = movie.poster_path ? IMAGE_URL + movie.poster_path : PLACEHOLDER; poster.alt = `${movie.title || "Movie"} poster`; heroContent.appendChild(poster);
    const info = document.createElement("div"); info.className = "cinema-main-info";
    const title = document.createElement("h1"); title.textContent = movie.title || "Untitled"; info.appendChild(title);
    if (movie.tagline) { const tagline = document.createElement("p"); tagline.className = "cinema-tagline"; tagline.textContent = movie.tagline; info.appendChild(tagline); }
    const meta = document.createElement("div"); meta.className = "cinema-meta";
    [movie.release_date, movie.runtime ? `${movie.runtime} min` : "", `⭐ ${Number(movie.vote_average || 0).toFixed(1)}/10`].filter(Boolean).forEach(value => { const span = document.createElement("span"); span.textContent = value; meta.appendChild(span); });
    info.appendChild(meta);
    if (externalRatings) {
      const ratingsBox = document.createElement("div"); ratingsBox.className = "external-ratings";
      const imdb = document.createElement("div"); imdb.className = "external-rating imdb-rating";
      const imdbLabel = document.createElement("strong"); imdbLabel.textContent = "IMDb";
      const imdbValue = document.createElement("span"); imdbValue.textContent = externalRatings.imdbRating && externalRatings.imdbRating !== "N/A" ? `⭐ ${externalRatings.imdbRating}/10` : "Not available";
      imdb.append(imdbLabel, imdbValue); ratingsBox.appendChild(imdb);
      const rt = (externalRatings.Ratings || []).find(item => item.Source === "Rotten Tomatoes");
      const rtBox = document.createElement("div"); rtBox.className = "external-rating rotten-rating";
      const rtLabel = document.createElement("strong"); rtLabel.textContent = "Rotten Tomatoes";
      const rtValue = document.createElement("span"); rtValue.textContent = rt && rt.Value && rt.Value !== "N/A" ? `🍅 ${rt.Value}` : "Not available";
      rtBox.append(rtLabel, rtValue); ratingsBox.appendChild(rtBox);
      info.appendChild(ratingsBox);
    } else {
      const ratingsNote = document.createElement("p"); ratingsNote.className = "ratings-note";
      ratingsNote.textContent = OMDB_API_KEY === "PASTE_YOUR_OMDB_API_KEY_HERE" ? "Add your free OMDb API key in script.js to show IMDb and Rotten Tomatoes ratings." : "IMDb / Rotten Tomatoes ratings are not available for this title.";
      info.appendChild(ratingsNote);
    }
    const genreBox = document.createElement("div"); genreBox.className = "cinema-genres";
    (movie.genres || []).forEach(genre => { const span = document.createElement("span"); span.textContent = genre.name; genreBox.appendChild(span); });
    info.appendChild(genreBox);
    const actions = document.createElement("div"); actions.className = "cinema-actions";
    if (trailer) { const link = document.createElement("a"); link.className = "cinema-trailer-button"; link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}`; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "▶ Watch Trailer"; actions.appendChild(link); }
    const watch = document.createElement("button"); watch.className = "cinema-watch-button"; watch.textContent = "📌 Add to Watchlist"; watch.onclick = () => window.addToWatchlist(movie); actions.appendChild(watch);
    const favorite = document.createElement("button"); favorite.className = "cinema-favorite-button"; favorite.textContent = "❤️ Add to Favorites"; favorite.onclick = () => window.addToFavorites(movie); actions.appendChild(favorite);
    info.appendChild(actions); heroContent.appendChild(info); hero.appendChild(heroContent); details.appendChild(hero);
    addSectionTitle(details, "About the Movie");
    const overview = document.createElement("p"); overview.className = "cinema-overview"; overview.textContent = movie.overview || "No overview available."; details.appendChild(overview);
    const crewBox = document.createElement("div"); crewBox.className = "cinema-crew-info";
    const directorText = document.createElement("p"); directorText.innerHTML = "<strong>Director</strong><br>"; directorText.append(document.createTextNode(director ? director.name : "Unknown")); crewBox.appendChild(directorText);
    const writerText = document.createElement("p"); writerText.innerHTML = "<strong>Writers</strong><br>"; writerText.append(document.createTextNode(writers.join(", ") || "Unavailable")); crewBox.appendChild(writerText); details.appendChild(crewBox);
    addSectionTitle(details, "Cast & Actors");
    const castList = document.createElement("div"); castList.className = "cinema-cast-list";
    (credits.cast || []).slice(0, 12).forEach(person => {
      const card = document.createElement("div"); card.className = "cinema-cast-card";
      const image = document.createElement("img"); image.src = person.profile_path ? PROFILE_URL + person.profile_path : "https://placehold.co/150x190/102522/ffffff?text=No+Photo"; image.alt = person.name || "Cast member"; image.loading = "lazy"; card.appendChild(image);
      const name = document.createElement("h4"); name.textContent = person.name || "Unknown"; card.appendChild(name);
      const character = document.createElement("p"); character.textContent = person.character || ""; card.appendChild(character); castList.appendChild(card);
    }); details.appendChild(castList);
    addSectionTitle(details, "Behind the Film");
    const crewGrid = document.createElement("div"); crewGrid.className = "cinema-key-crew";
    (credits.crew || []).filter(p => ["Producer", "Editor", "Composer", "Director of Photography"].includes(p.job)).slice(0, 8).forEach(person => {
      const card = document.createElement("div"); card.className = "cinema-key-crew-card"; const strong = document.createElement("strong"); strong.textContent = person.job; const name = document.createElement("p"); name.textContent = person.name; card.append(strong, name); crewGrid.appendChild(card);
    }); details.appendChild(crewGrid);
    addSectionTitle(details, "⭐ Audience Reviews");
    const reviewSection = document.createElement("div"); reviewSection.id = "reviewSection"; reviewSection.className = "cinema-review-section";
    const label = document.createElement("label"); label.htmlFor = "reviewRating"; label.textContent = "Rate this movie:"; reviewSection.appendChild(label);
    const rating = document.createElement("select"); rating.id = "reviewRating";
    for (let i = 5; i >= 1; i--) { const option = document.createElement("option"); option.value = String(i); option.textContent = `${"⭐".repeat(i)} (${i}/5)`; rating.appendChild(option); }
    reviewSection.appendChild(rating);
    const reviewInput = document.createElement("textarea"); reviewInput.id = "reviewText"; reviewInput.maxLength = 1000; reviewInput.placeholder = "Write your review..."; reviewSection.appendChild(reviewInput);
    const submit = document.createElement("button"); submit.type = "button"; submit.textContent = "Submit Review"; submit.onclick = () => window.submitMovieReview(movie.id); reviewSection.appendChild(submit);
    const reviews = document.createElement("div"); reviews.id = "reviewsList"; reviewSection.appendChild(reviews); details.appendChild(reviewSection);
    if (window.loadMovieReviews) window.loadMovieReviews(movie.id);
  } catch (error) {
    if (requestId !== currentDetailsRequest) return;
    console.error("Movie details error:", error); resetMovieTheme(details); details.innerHTML = "";
    const message = document.createElement("p"); message.textContent = `Unable to load movie details: ${error.message}`; details.appendChild(message);
    const retry = document.createElement("button"); retry.textContent = "Try Again"; retry.onclick = () => showMovieDetails(movieId, standaloneTab); details.appendChild(retry);
    const back = document.createElement("button"); back.textContent = "← Back to Movies"; back.onclick = () => { if (standaloneTab) { window.location.href = window.location.pathname; return; } details.hidden = true; details.style.display = "none"; Array.from(byId("mainContent").children).forEach(child => { child.hidden = false; }); }; details.appendChild(back);
  }
}
function addSectionTitle(parent, text) { const heading = document.createElement("h2"); heading.className = "cinema-section-title"; heading.textContent = text; parent.appendChild(heading); }

async function loadTrendingMovies(timeWindow = "day") {
  const container = byId("trendingMovies"); if (!container) return;
  container.innerHTML = "<p>Loading trending movies...</p>";
  document.querySelectorAll(".trending-tabs button").forEach(button => button.classList.remove("active"));
  const buttons = document.querySelectorAll(".trending-tabs button"); if (buttons[timeWindow === "day" ? 0 : 1]) buttons[timeWindow === "day" ? 0 : 1].classList.add("active");
  try { const data = await tmdb(`/trending/movie/${timeWindow}`); container.innerHTML = ""; (data.results || []).slice(0, 10).forEach(movie => container.appendChild(makeMovieCard(movie, { discovery: true, actions: false }))); }
  catch (error) { console.error("Trending movies error:", error); container.textContent = "Unable to load trending movies."; }
}
async function loadUpcomingMovies() {
  const container = byId("upcomingMovies"); if (!container) return;
  container.innerHTML = "<p>Loading upcoming movies...</p>";
  try { const today = new Date().toISOString().slice(0, 10); const data = await tmdb(`/discover/movie?sort_by=popularity.desc&include_adult=false&primary_release_date.gte=${today}&region=IN`); container.innerHTML = ""; (data.results || []).slice(0, 5).forEach(movie => container.appendChild(makeMovieCard(movie, { discovery: true, actions: false }))); if (!data.results || !data.results.length) container.textContent = "No upcoming movies found."; }
  catch (error) { console.error("Upcoming movies error:", error); container.textContent = "Unable to load upcoming movies."; }
}
function toggleLanguageMenu() { const menu = byId("languageMenu"); if (menu) menu.hidden = !menu.hidden; }
function applyLanguageFilter() {
  const select = byId("movieLanguage"), language = select ? select.value : "all";
  const params = new URLSearchParams({ sort_by: "popularity.desc", include_adult: "false", page: "1" });
  if (language !== "all") { params.set("with_original_language", language); if (["hi","kn","te","ta","ml","bn","mr","pa","gu","ur"].includes(language)) params.set("with_origin_country", "IN"); }
  const menu = byId("languageMenu"); if (menu) menu.hidden = true;
  loadDiscoveredMovies(params.toString());
}
async function loadDiscoveredMovies(params) {
  const container = byId("movies"), details = byId("movie-details"); if (!container || !details) return;
  const requestId = ++currentMovieRequest; currentDetailsRequest++; details.hidden = true; container.hidden = false; container.style.display = "grid"; container.innerHTML = "<p>Loading movies...</p>";
  try { const data = await tmdb(`/discover/movie?${params}`); if (requestId !== currentMovieRequest) return; currentMovieList = data.results || []; container.innerHTML = ""; if (!currentMovieList.length) { container.textContent = "No movies found for this language."; return; } currentMovieList.forEach(movie => container.appendChild(makeMovieCard(movie))); }
  catch (error) { if (requestId !== currentMovieRequest) return; console.error("Language filter error:", error); container.textContent = "Unable to load movies. Please try again."; }
}

// ADVANCED FILTERS: OR within selected languages/genres; AND between filter categories.
function openFilterPage() {
  byId("mainContent").hidden = true; byId("watchlist-section").hidden = true; byId("movie-game").hidden = true;
  byId("filterPage").hidden = false; byId("filterPage").scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeFilterPage() {
  byId("filterPage").hidden = true; byId("mainContent").hidden = false;
}
function checkedValues(id) { return Array.from(document.querySelectorAll(`#${id} input[type="checkbox"]:checked`)).map(input => input.value); }
function resetAdvancedFilters() {
  document.querySelectorAll("#filterPage input[type=checkbox]").forEach(input => input.checked = false);
  ["filterYearFrom", "filterYearTo"].forEach(id => { if (byId(id)) byId(id).value = ""; });
  byId("filterRating").value = "0"; byId("filterRuntime").value = "any"; byId("filterSort").value = "popularity.desc";
  byId("filterResults").innerHTML = ""; byId("filterStatus").textContent = "Filters reset. Choose your preferences and find movies.";
}
async function applyAdvancedFilters() {
  const status = byId("filterStatus"), results = byId("filterResults");
  const languages = checkedValues("filterLanguages"), genres = checkedValues("filterGenres");
  const yearFrom = byId("filterYearFrom").value.trim(), yearTo = byId("filterYearTo").value.trim();
  const rating = Number(byId("filterRating").value || 0), runtime = byId("filterRuntime").value, sort = byId("filterSort").value;
  if (yearFrom && (!/^\d{4}$/.test(yearFrom) || Number(yearFrom) < 1900 || Number(yearFrom) > 2100)) { status.textContent = "Enter a valid start year between 1900 and 2100."; return; }
  if (yearTo && (!/^\d{4}$/.test(yearTo) || Number(yearTo) < 1900 || Number(yearTo) > 2100)) { status.textContent = "Enter a valid end year between 1900 and 2100."; return; }
  if (yearFrom && yearTo && Number(yearFrom) > Number(yearTo)) { status.textContent = "The start year must be earlier than or equal to the end year."; return; }
  const requestId = ++filterRequestId; results.innerHTML = ""; status.textContent = "Finding movies that match your filters...";
  const base = new URLSearchParams({ include_adult: "false", include_video: "false", sort_by: sort, page: "1", "vote_count.gte": "10" });
  if (genres.length) base.set("with_genres", genres.join("|"));
  if (yearFrom) base.set("primary_release_date.gte", `${yearFrom}-01-01`);
  if (yearTo) base.set("primary_release_date.lte", `${yearTo}-12-31`);
  if (rating > 0) base.set("vote_average.gte", String(rating));
  if (runtime === "short") base.set("with_runtime.lte", "89");
  if (runtime === "medium") { base.set("with_runtime.gte", "90"); base.set("with_runtime.lte", "120"); }
  if (runtime === "long") { base.set("with_runtime.gte", "121"); base.set("with_runtime.lte", "180"); }
  if (runtime === "verylong") base.set("with_runtime.gte", "181");
  try {
    // TMDB accepts one original-language code per request; merge and deduplicate selected languages.
    const languageList = languages.length ? languages : [""];
    const requests = languageList.map(language => {
      const params = new URLSearchParams(base);
      if (language) params.set("with_original_language", language);
      if (language && ["hi","kn","te","ta","ml","bn","mr","pa","gu","ur"].includes(language)) params.set("with_origin_country", "IN");
      return tmdb(`/discover/movie?${params.toString()}`);
    });
    const responses = await Promise.all(requests);
    if (requestId !== filterRequestId) return;
    const unique = new Map();
    responses.forEach(data => (data.results || []).forEach(movie => { if (!unique.has(movie.id)) unique.set(movie.id, movie); }));
    let movies = Array.from(unique.values());
    if (sort === "vote_average.desc") movies.sort((a,b) => (b.vote_average || 0) - (a.vote_average || 0));
    else if (sort === "primary_release_date.desc") movies.sort((a,b) => (b.release_date || "").localeCompare(a.release_date || ""));
    else if (sort === "primary_release_date.asc") movies.sort((a,b) => (a.release_date || "").localeCompare(b.release_date || ""));
    else if (sort === "original_title.asc") movies.sort((a,b) => (a.title || "").localeCompare(b.title || ""));
    else movies.sort((a,b) => (b.popularity || 0) - (a.popularity || 0));
    movies = movies.slice(0, 60);
    results.innerHTML = "";
    if (!movies.length) { status.textContent = "No movies matched those filters. Try removing one or two filters."; return; }
    status.textContent = `Found ${movies.length} matching movie${movies.length === 1 ? "" : "s"}. Select View Details for more information.`;
    movies.forEach(movie => results.appendChild(makeMovieCard(movie)));
  } catch (error) {
    if (requestId !== filterRequestId) return;
    console.error("Advanced filter error:", error); status.textContent = `Unable to find movies: ${error.message}`;
  }
}

function loadFirebaseScript(url) {
  return new Promise((resolve, reject) => { const script = document.createElement("script"); script.src = url; script.onload = resolve; script.onerror = () => reject(new Error("Could not load Firebase SDK.")); document.head.appendChild(script); });
}
async function startFirebase() {
  const message = byId("authMessage");
  try {
    await loadFirebaseScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
    await loadFirebaseScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js");
    await loadFirebaseScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js");
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    auth = firebase.auth(); db = firebase.firestore();
    window.showProfile = function() {
      const user = auth.currentUser; if (!user) { alert("Please login first!"); return; }
      byId("profileName").textContent = user.displayName || "Not provided"; byId("profileEmail").textContent = user.email || "Not available"; byId("profileUID").textContent = user.uid;
      byId("profileDate").textContent = user.metadata.creationTime ? new Date(user.metadata.creationTime).toLocaleDateString() : "Not available";
      const savedPicture = localStorage.getItem("profilePicture_" + user.uid); if (savedPicture) byId("profilePicture").src = savedPicture; byId("profileSection").hidden = false;
    };
    window.closeProfile = () => { byId("profileSection").hidden = true; };
    const profileInput = byId("profileImageInput");
    if (profileInput) profileInput.addEventListener("change", event => {
      const file = event.target.files && event.target.files[0]; if (!file) return;
      if (!file.type.startsWith("image/")) { alert("Please select an image."); return; }
      if (file.size > 2 * 1024 * 1024) { alert("Please select an image smaller than 2 MB."); return; }
      const reader = new FileReader(); reader.onload = () => { byId("profilePicture").src = reader.result; if (auth.currentUser) { try { localStorage.setItem("profilePicture_" + auth.currentUser.uid, reader.result); } catch (e) { alert("Image is too large to store on this device."); } } }; reader.readAsDataURL(file);
    });
    window.addToWatchlist = async function(movie) {
      const user = auth.currentUser; if (!user) { alert("Please login to use your watchlist!"); return; }
      try { await db.collection("users").doc(user.uid).collection("watchlist").doc(String(movie.id)).set({ movieId: movie.id, title: movie.title, poster: movie.poster_path || "", rating: movie.vote_average || 0, releaseDate: movie.release_date || "" }); alert("📌 Movie added to your watchlist!"); }
      catch (error) { console.error(error); alert("Unable to add movie to watchlist."); }
    };
    window.loadWatchlist = async function() {
      const container = byId("watchlistMovies"), user = auth.currentUser; if (!user) { container.textContent = "Please login to view your watchlist."; return; }
      container.textContent = "Loading your watchlist...";
      try {
        const snapshot = await db.collection("users").doc(user.uid).collection("watchlist").get(); container.innerHTML = "";
        if (snapshot.empty) { container.textContent = "Your watchlist is empty."; return; }
        snapshot.forEach(doc => {
          const movie = doc.data(), card = document.createElement("article"); card.className = "movie-card";
          const img = document.createElement("img"); img.src = movie.poster ? IMAGE_URL + movie.poster : PLACEHOLDER; img.alt = movie.title || "Movie poster"; card.appendChild(img);
          const title = document.createElement("h3"); title.textContent = movie.title || "Untitled"; card.appendChild(title);
          const rating = document.createElement("p"); rating.textContent = `⭐ ${Number(movie.rating || 0).toFixed(1)}/10`; card.appendChild(rating);
          const remove = document.createElement("button"); remove.textContent = "❌ Remove"; remove.onclick = async () => { try { await db.collection("users").doc(user.uid).collection("watchlist").doc(doc.id).delete(); window.loadWatchlist(); } catch (error) { console.error(error); alert("Unable to remove this movie."); } }; card.appendChild(remove); container.appendChild(card);
        });
      } catch (error) { console.error(error); container.textContent = "Unable to load watchlist."; }
    };
    window.addToFavorites = async function(movie) {
      const user = auth.currentUser; if (!user) { alert("Please login to add favorite movies!"); return; }
      try { await db.collection("users").doc(user.uid).collection("favorites").doc(String(movie.id)).set({ movieId: movie.id, title: movie.title, poster: movie.poster_path || "", rating: movie.vote_average || 0, releaseDate: movie.release_date || "" }); alert("❤️ Movie added to favorites!"); }
      catch (error) { console.error(error); alert("Unable to save favorite movie."); }
    };
    window.submitMovieReview = async function(movieId) {
      const user = auth.currentUser; if (!user) { alert("Please login to write a review!"); return; }
      const ratingElement = byId("reviewRating"), reviewElement = byId("reviewText"); if (!ratingElement || !reviewElement) return;
      const rating = Number(ratingElement.value), review = reviewElement.value.trim(); if (!review) { alert("Please write your review!"); return; }
      try { await db.collection("movieReviews").doc(String(movieId)).collection("reviews").doc(user.uid).set({ username: user.displayName || "Movie Lover", rating, review, createdAt: firebase.firestore.FieldValue.serverTimestamp() }); reviewElement.value = ""; alert("Your review has been submitted!"); window.loadMovieReviews(movieId); }
      catch (error) { console.error(error); alert("Unable to submit review. Check Firestore rules."); }
    };
    window.loadMovieReviews = async function(movieId) {
      const list = byId("reviewsList"); if (!list) return; list.textContent = "Loading reviews...";
      try {
        const snapshot = await db.collection("movieReviews").doc(String(movieId)).collection("reviews").get(); list.innerHTML = "";
        if (snapshot.empty) { list.textContent = "No reviews yet. Be the first!"; return; }
        snapshot.forEach(doc => {
          const data = doc.data(), card = document.createElement("div"); card.className = "review-card";
          const name = document.createElement("h4"); name.textContent = "👤 " + (data.username || "Movie Lover");
          const stars = document.createElement("p"); stars.textContent = "⭐".repeat(Number(data.rating) || 0) + ` (${data.rating}/5)`;
          const body = document.createElement("p"); body.textContent = data.review || ""; card.append(name, stars, body);
          if (auth.currentUser && auth.currentUser.uid === doc.id) { const remove = document.createElement("button"); remove.textContent = "🗑️ Delete My Review"; remove.onclick = async () => { if (!confirm("Delete your review?")) return; try { await db.collection("movieReviews").doc(String(movieId)).collection("reviews").doc(doc.id).delete(); window.loadMovieReviews(movieId); } catch (error) { console.error(error); alert("Unable to delete review."); } }; card.appendChild(remove); }
          list.appendChild(card);
        });
      } catch (error) { console.error(error); list.textContent = "Unable to load reviews."; }
    };
    window.signUp = async function() {
      const username = byId("username").value.trim(), email = byId("email").value.trim(), password = byId("password").value;
      if (!username || !email || !password) { message.textContent = "Please fill all fields."; return; }
      try { const result = await auth.createUserWithEmailAndPassword(email, password); await result.user.updateProfile({ displayName: username }); message.textContent = "Account created successfully!"; }
      catch (error) { message.textContent = error.message; }
    };
    window.login = async function() {
      const email = byId("email").value.trim(), password = byId("password").value;
      if (!email || !password) { message.textContent = "Enter your email and password."; return; }
      try { await auth.signInWithEmailAndPassword(email, password); message.textContent = "Login successful!"; }
      catch (error) { message.textContent = error.message; }
    };
    window.logout = async function() { try { await auth.signOut(); message.textContent = "Logged out successfully!"; } catch (error) { message.textContent = error.message; } };
    auth.onAuthStateChanged(user => {
      const authSection = byId("authSection"), accountBar = byId("accountBar"), welcome = byId("welcomeUser");
      if (authSection) authSection.hidden = !!user;
      if (accountBar) accountBar.hidden = !user;
      if (welcome) welcome.textContent = user ? "Welcome, " + (user.displayName || user.email) : "";
      if (user && message) message.textContent = "Welcome, " + (user.displayName || user.email);
    });
    console.log("Firebase connected successfully!");
  } catch (error) { console.error("Firebase error:", error); if (message) message.textContent = "Firebase could not load. Check your connection and live website domain."; }
}

window.openWatchlist = function() { byId("mainContent").hidden = true; byId("watchlist-section").hidden = false; byId("movie-game").hidden = true; byId("filterPage").hidden = true; if (window.loadWatchlist) window.loadWatchlist(); };
window.closeWatchlist = function() { byId("watchlist-section").hidden = true; byId("mainContent").hidden = false; };
window.openMovieGame = function() { byId("mainContent").hidden = true; byId("watchlist-section").hidden = true; byId("filterPage").hidden = true; byId("movie-game").hidden = false; currentQuestion = 0; gameScore = 0; showMovieQuestion(); };
window.closeMovieGame = function() { byId("movie-game").hidden = true; byId("mainContent").hidden = false; };

const movieQuiz = [
  {emoji:"🚢 ❤️ 🧊",answer:"Titanic",options:["Titanic","Avatar","Jaws","The Notebook"]},
  {emoji:"🦁 👑 🌅",answer:"The Lion King",options:["Madagascar","The Jungle Book","The Lion King","Tarzan"]},
  {emoji:"🕷️ 🧑 🏙️",answer:"Spider-Man",options:["Batman","Iron Man","Spider-Man","Superman"]},
  {emoji:"🧙‍♂️ ⚡ 🏰",answer:"Harry Potter",options:["Harry Potter","The Hobbit","Frozen","Doctor Strange"]},
  {emoji:"🦖 🌴 🚙",answer:"Jurassic Park",options:["King Kong","Jurassic Park","Godzilla","Jumanji"]},
  {emoji:"💙 👽 🌳",answer:"Avatar",options:["Avatar","Alien","Dune","The Martian"]},
  {emoji:"🤖 🚀 🌌",answer:"Interstellar",options:["Gravity","Interstellar","WALL-E","The Matrix"]},
  {emoji:"🐼 🥋 🐉",answer:"Kung Fu Panda",options:["Mulan","Kung Fu Panda","Shrek","Ratatouille"]},
  {emoji:"👨‍🎤 🎸 🌟",answer:"Rockstar",options:["Jersey","Rockstar","Aashiqui 2","Animal"]},
  {emoji:"🚗 💨 🏁",answer:"Fast & Furious",options:["Cars","Baby Driver","Fast & Furious","Rush"]}
];
function showMovieQuestion() {
  const question = movieQuiz[currentQuestion]; gameAnswered = false;
  byId("game-score").textContent = gameScore; byId("game-question").textContent = currentQuestion + 1; byId("movie-emojis").textContent = question.emoji; byId("game-message").textContent = ""; byId("next-question").hidden = true; byId("next-question").textContent = "Next Question ➡️"; byId("next-question").onclick = nextMovieQuestion;
  const options = byId("game-options"); options.innerHTML = "";
  question.options.forEach(option => { const button = document.createElement("button"); button.type = "button"; button.textContent = option; button.onclick = () => checkMovieAnswer(option, button); options.appendChild(button); });
}
function checkMovieAnswer(selected, selectedButton) {
  if (gameAnswered) return; gameAnswered = true; const question = movieQuiz[currentQuestion];
  if (selected === question.answer) { gameScore += 10; byId("game-message").textContent = "✅ Correct Answer! +10 Points"; }
  else byId("game-message").textContent = "❌ Correct answer: " + question.answer;
  document.querySelectorAll("#game-options button").forEach(button => { button.disabled = true; if (button.textContent === question.answer) button.style.background = "#167a48"; });
  if (selected !== question.answer) selectedButton.style.background = "#a52d4b";
  byId("game-score").textContent = gameScore; byId("next-question").textContent = currentQuestion === movieQuiz.length - 1 ? "🏆 See Final Score" : "Next Question ➡️"; byId("next-question").hidden = false;
}
function nextMovieQuestion() {
  currentQuestion++;
  if (currentQuestion >= movieQuiz.length) { byId("movie-emojis").textContent = "🏆"; byId("game-options").innerHTML = ""; byId("game-message").textContent = `Game Over! Your Final Score: ${gameScore} / 100`; byId("next-question").textContent = "🔄 Play Again"; byId("next-question").onclick = () => { currentQuestion = 0; gameScore = 0; showMovieQuestion(); }; return; }
  showMovieQuestion();
}
async function loadLoginPosters() {
  try { const data = await tmdb("/movie/popular"); const posters = (data.results || []).filter(movie => movie.poster_path).slice(0, 12); [1,2,3].forEach(row => { const track = byId("posterTrack" + row); if (!track) return; const markup = posters.map(movie => `<img src="${IMAGE_URL}${movie.poster_path}" alt="Movie poster" loading="eager">`).join(""); track.innerHTML = markup + markup; }); }
  catch (error) { console.warn("Login poster background unavailable:", error); }
}

document.addEventListener("DOMContentLoaded", () => {
  // Populate the animated poster wall while the login screen is visible.
  loadLoginPosters();
  const search = byId("search"); if (search) search.addEventListener("keydown", event => { if (event.key === "Enter") searchMovie(); });
  const movieId = new URLSearchParams(window.location.search).get("movie");
  if (movieId) {
    byId("authSection").hidden = true;
    byId("accountBar").hidden = true;
    byId("mainContent").hidden = true;
    showMovieDetails(movieId, true);
  } else {
    loadMovies(); loadTrendingMovies("day"); loadUpcomingMovies();
  }
});
startFirebase();
