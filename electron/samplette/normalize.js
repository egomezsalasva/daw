function youtubeIdFromUrl(url) {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) {
      return parsed.pathname.replace(/^\//, "") || null;
    }
    return parsed.searchParams.get("v");
  } catch {
    const match = String(url).match(/[?&]v=([\w-]{6,})/);
    return match ? match[1] : null;
  }
}

function normalizeSample(entry) {
  if (!entry || entry.error) {
    return null;
  }
  const youtubeId = youtubeIdFromUrl(entry.url);
  const artists = entry.discogs?.artist_array || [];
  const labels = (entry.discogs?.label_array || [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter(Boolean);
  const title =
    entry.best_title ||
    entry.title ||
    (artists.length ? artists.join(", ") : "Samplette");
  const channelId = entry.channel_id || null;
  const mbid = entry.acousticbrainz?.mbid || null;
  const coverImage = entry.discogs?.cover_image || entry.discogs?.thumb || null;
  return {
    id: entry.id,
    title,
    artists,
    artist: artists.join(", ") || null,
    release: entry.discogs?.title || null,
    channel: entry.channel || "",
    channelId,
    channelUrl: channelId
      ? `https://www.youtube.com/channel/${channelId}`
      : null,
    url: entry.url,
    youtubeId,
    duration: Number(entry.duration) || 0,
    views: entry.views ?? null,
    year: entry.discogs?.year ?? null,
    genres: entry.discogs?.genre_array || [],
    styles: entry.discogs?.style_array || [],
    country: entry.discogs?.country || null,
    labels,
    label: labels.join(", ") || null,
    copyright: entry.discogs?.copyright || null,
    discogsUri: entry.discogs?.uri || null,
    acousticbrainzMbid: mbid,
    acousticbrainzUrl: mbid ? `https://acousticbrainz.org/${mbid}` : null,
    coverImage,
    thumb: youtubeId
      ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
      : coverImage,
    tempo: entry.acousticbrainz?.tempo ?? null,
    key:
      entry.acousticbrainz?.tonality ||
      (entry.acousticbrainz?.key && entry.acousticbrainz?.scale
        ? `${entry.acousticbrainz.key} ${entry.acousticbrainz.scale}`
        : null),
  };
}

module.exports = {
  youtubeIdFromUrl,
  normalizeSample,
};
