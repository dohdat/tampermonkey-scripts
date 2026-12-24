package io.github.dohdat.ridotv;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class ImdbRatingIndexTest {
    @Test
    public void retainsOnlyVerifiedScoresAboveSevenAndLooksUpUnsortedIds() throws IOException {
        ImdbRatingIndex index = read("tconst\taverageRating\tnumVotes\n"
                + "tt35685457\t8.2\t3000\n"
                + "tt0012000\t7.1\t25\n"
                + "tt0012001\t7.0\t350\n"
                + "tt31614143\t6.9\t6800\n"
                + "tt72200000\t10.0\t42\n"
                + "tt0012003\t8.6x\t25\n"
                + "tt0012004\t\\N\t25\n");

        assertEquals(82, index.ratingFor("tt35685457"));
        assertEquals(71, index.ratingFor("tt0012000"));
        assertEquals(100, index.ratingFor("tt72200000"));
        assertEquals(0, index.ratingFor("tt0012001"));
        assertEquals(0, index.ratingFor("tt31614143"));
        assertEquals(0, index.ratingFor("tt0012003"));
        assertEquals(0, index.ratingFor("tt0012004"));
        assertEquals(0, index.ratingFor("tt0012005"));
    }

    @Test(expected = IOException.class)
    public void rejectsNonDatasetResponse() throws IOException {
        read("<!doctype html>");
    }

    @Test
    public void acceptsOnlyIdsRepresentableInTheIndex() {
        assertTrue(ImdbRatingIndex.validId("tt134217727"));
        assertFalse(ImdbRatingIndex.validId("tt134217728"));
        assertFalse(ImdbRatingIndex.validId("tt0012000/ratings"));
        assertFalse(ImdbRatingIndex.validId("tt123"));
    }

    private static ImdbRatingIndex read(String dataset) throws IOException {
        try (ByteArrayInputStream reader = new ByteArrayInputStream(dataset.getBytes(StandardCharsets.US_ASCII))) {
            return ImdbRatingIndex.read(reader);
        }
    }
}
