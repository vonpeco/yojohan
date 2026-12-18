package net.yojohan.share;

import java.net.URI;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Parses content only, never treats content or caller-supplied metadata as authorization. */
final class ShareInput {
    private static final Pattern URL = Pattern.compile("(?i)(?<![^\\s(\\[<])https://[^\\s<>\\[\\]()]+");
    private static final Pattern PATH = Pattern.compile("/(?:[a-zA-Z0-9_]{1,15}/status|i/web/status)/([1-9][0-9]{0,19})/?");

    static String tweetId(String mime, CharSequence input) {
        if (!"text/plain".equals(mime) || input == null || input.length() > 8192) return null;
        Matcher links = URL.matcher(input.toString());
        String id = null;
        while (links.find()) {
            try {
                URI uri = URI.create(links.group());
                String host = uri.getHost();
                if (host == null || uri.getRawUserInfo() != null || uri.getPort() != -1) continue;
                host = host.toLowerCase(Locale.ROOT);
                if (!host.matches("(?:www\\.|mobile\\.)?(?:x\\.com|twitter\\.com)")) continue;
                Matcher path = PATH.matcher(uri.getRawPath());
                if (!path.matches()) continue;
                String found = path.group(1);
                if (id != null && !id.equals(found)) return null;
                id = found;
            } catch (IllegalArgumentException ignored) {
                // A malformed link is not a valid status.
            }
        }
        return id;
    }
    private ShareInput() {}
}
