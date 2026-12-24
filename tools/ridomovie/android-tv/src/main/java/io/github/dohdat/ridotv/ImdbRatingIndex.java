package io.github.dohdat.ridotv;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.regex.Pattern;

final class ImdbRatingIndex {
    private static final Pattern ID = Pattern.compile("tt[0-9]{7,9}");
    private static final byte[] HEADER = "tconst\taverageRating\tnumVotes".getBytes(StandardCharsets.US_ASCII);
    private static final int SCORE_BITS = 5;
    private static final int SCORE_MASK = (1 << SCORE_BITS) - 1;
    private static final int MINIMUM_RATING = 70;
    private static final int MAX_RATED_TITLES = 2_000_000;
    private static final int MAX_DATA_BYTES = 120_000_000;
    private final int[] entries;
    private final int size;

    private ImdbRatingIndex(int[] entries, int size) {
        this.entries = entries;
        this.size = size;
    }

    static boolean validId(String id) {
        return id != null && ID.matcher(id).matches() && Integer.parseInt(id.substring(2)) <= (-1 >>> SCORE_BITS);
    }

    static ImdbRatingIndex read(InputStream input) throws IOException {
        int[] entries = new int[65_536];
        int size = 0;
        int bytesRead = 0;
        byte[] buffer = new byte[32_768];
        byte[] line = new byte[64];
        int length = 0;
        boolean header = true;
        for (int count; (count = input.read(buffer)) != -1; ) {
            bytesRead += count;
            if (bytesRead > MAX_DATA_BYTES || Thread.currentThread().isInterrupted()) {
                throw new IOException("IMDb ratings read stopped");
            }
            // The feed contains millions of rows. Reuse buffers to avoid allocating strings per title.
            for (int i = 0; i < count; i++) {
                byte value = buffer[i];
                if (value != '\n') {
                    if (length == line.length) throw new IOException("Invalid IMDb rating row length");
                    line[length++] = value;
                    continue;
                }
                if (header) {
                    int headerLength = length > 0 && line[length - 1] == '\r' ? length - 1 : length;
                    if (!Arrays.equals(Arrays.copyOf(line, headerLength), HEADER)) {
                        throw new IOException("Invalid IMDb ratings header");
                    }
                    header = false;
                } else {
                    int entry = parseEntry(line, length);
                    if (entry != 0) {
                        if (size == MAX_RATED_TITLES) throw new IOException("Too many IMDb ratings");
                        if (size == entries.length) entries = Arrays.copyOf(entries, Math.min(size * 2, MAX_RATED_TITLES));
                        entries[size++] = entry;
                    }
                }
                length = 0;
            }
        }
        if (size == 0 || length != 0) throw new IOException("IMDb ratings are incomplete");
        Arrays.sort(entries, 0, size);
        return new ImdbRatingIndex(entries, size);
    }

    private static int parseEntry(byte[] line, int length) {
        if (length < 15 || line[0] != 't' || line[1] != 't') return 0;
        int idEnd = 9;
        while (idEnd < 11 && line[idEnd] != '\t') idEnd++;
        if (line[idEnd] != '\t') return 0;
        int start = idEnd + 1;
        if (start + 4 >= length) return 0;
        int score;
        if (line[start] == '1' && line[start + 1] == '0' && line[start + 2] == '.'
                && line[start + 3] == '0' && line[start + 4] == '\t') {
            score = 100;
        } else {
            int whole = line[start] - '0';
            int decimal = line[start + 2] - '0';
            if (whole < 7 || whole > 9 || decimal < 0 || decimal > 9
                    || line[start + 1] != '.' || line[start + 3] != '\t') return 0;
            score = whole * 10 + decimal;
            if (score <= MINIMUM_RATING) return 0;
        }
        int id = 0;
        for (int i = 2; i < idEnd; i++) {
            int digit = line[i] - '0';
            if (digit < 0 || digit > 9) return 0;
            id = id * 10 + digit;
        }
        if (id > (-1 >>> SCORE_BITS)) return 0;
        return (id << SCORE_BITS) | (score - MINIMUM_RATING);
    }

    private static int key(String id) {
        return Integer.parseInt(id.substring(2)) << SCORE_BITS;
    }

    int ratingFor(String id) {
        if (!validId(id)) return 0;
        int key = key(id);
        int index = ~Arrays.binarySearch(entries, 0, size, key);
        if (index >= 0 && index < size && (entries[index] & ~SCORE_MASK) == key) {
            return MINIMUM_RATING + (entries[index] & SCORE_MASK);
        }
        return 0;
    }
}
