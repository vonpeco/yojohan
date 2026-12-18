package net.yojohan.share;

public final class ShareInputTest {
    static void expect(String expected, String mime, CharSequence input) {
        String actual = ShareInput.tweetId(mime, input);
        if (!java.util.Objects.equals(expected, actual)) throw new AssertionError("Unexpected result: " + actual);
    }
    public static void main(String[] args) {
        expect("123", "text/plain", "https://x.com/yojohan/status/123?s=20");
        expect("123", "text/plain", "Look at https://mobile.twitter.com/i/web/status/123");
        expect("123", "text/plain", "(https://x.com/a/status/123)");
        expect("123", "text/plain", "https://x.com/a/status/123 https://twitter.com/a/status/123");
        expect(null, "text/plain", "https://x.com/a/status/123 https://x.com/a/status/456");
        expect(null, "text/html", "https://x.com/a/status/123");
        expect(null, "text/plain", null);
        expect(null, "text/plain", "a".repeat(8193));
        expect(null, "text/plain", "https://evil.example/https://x.com/a/status/123");
        expect(null, "text/plain", "https://x.com.evil.example/a/status/123");
        expect(null, "text/plain", "https://evil.example@x.com/a/status/123");
        expect(null, "text/plain", "https://x.com:8443/a/status/123");
        expect(null, "text/plain", "https://x.com/a/status/123extra");
        expect(null, "text/plain", "https://x.com/a/status/0123");
        expect(null, "text/plain", "https://x.com/a/status/123456789012345678901");
        expect(null, "text/plain", "http://x.com/a/status/123");
        System.out.println("Share input checks passed");
    }
}
