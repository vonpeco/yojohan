function NativeXPost({ id }: { id: string }) {
  const { data, error, isLoading } = useTweet(id);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [id]);

  if (data && !error) {
    const tweet = enrichTweet(data);

    const renderMedia = (
      entry: typeof tweet | NonNullable<typeof tweet.quoted_tweet>
    ) => {
      const photos = entry.mediaDetails?.filter((item) => item.type === "photo");
      const videos =
        entry.mediaDetails?.filter(
          (item) => item.type === "video" || item.type === "animated_gif"
        ) ?? [];

      return (
        <>
          {!!photos?.length && (
            <TweetMedia tweet={{ ...entry, mediaDetails: photos }} />
          )}
          {videos.map((item, index) => {
            const variant =
              "video_info" in item
                ? item.video_info?.variants
                    .filter(
                      (v) =>
                        v.content_type === "video/mp4" &&
                        v.url.startsWith("https://video.twimg.com/")
                    )
                    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]
                : undefined;

            return (
              <div
                key={index}
                style={{
                  marginTop: "0.75rem",
                  overflow: "hidden",
                  border: "var(--tweet-border)",
                  borderRadius: 12,
                }}
              >
                {variant ? (
                  <YojohanVideo
                    url={
                      "https://yojohan-video.madcapsoru.workers.dev/api/video?url=" +
                      encodeURIComponent(variant.url)
                    }
                    poster={item.media_url_https}
                    id={id}
                    gif={item.type === "animated_gif"}
                  />
                ) : (
                  <XPreviewFallback id={id} />
                )}
              </div>
            );
          })}
        </>
      );
    };

    const quote = tweet.quoted_tweet;
    const hasVideo = (entry: typeof tweet | NonNullable<typeof quote>) =>
      entry.mediaDetails?.some(
        (item) => item.type === "video" || item.type === "animated_gif"
      );

    if (!hasVideo(tweet) && !(quote && hasVideo(quote))) {
      return (
        <div className="feed-native-x" data-theme="dark">
          <EmbeddedTweet tweet={data} />
        </div>
      );
    }

    return (
      <div className="feed-native-x" data-theme="dark">
        <TweetContainer>
          <TweetHeader tweet={tweet} />
          {tweet.in_reply_to_status_id_str && <TweetInReplyTo tweet={tweet} />}
          <TweetBody tweet={tweet} />
          {renderMedia(tweet)}
          {quote && (
            <>
              <QuotedTweet
                tweet={{
                  ...quote,
                  mediaDetails: quote.mediaDetails?.filter(
                    (item) => item.type === "photo"
                  ),
                }}
              />
              {hasVideo(quote) &&
                renderMedia({
                  ...quote,
                  mediaDetails: quote.mediaDetails?.filter(
                    (item) => item.type !== "photo"
                  ),
                })}
            </>
          )}
          <TweetInfo tweet={tweet} />
          <TweetActions tweet={tweet} />
          <TweetReplies tweet={tweet} />
        </TweetContainer>
      </div>
    );
  }

  if (error || timedOut || !isLoading) return <XPreviewFallback id={id} />;

  return (
    <div className="feed-native-loading" role="status">
      Cargando publicación de X…
    </div>
  );
}
