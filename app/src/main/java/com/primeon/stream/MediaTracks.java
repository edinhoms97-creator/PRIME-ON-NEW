package com.primeon.stream;

import android.media.MediaFormat;
import android.media.MediaPlayer;
import android.media.MediaPlayer.TrackInfo;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

/** Faixas realmente enumeradas pelo decoder. Índices pertencem só a este MediaPlayer. */
final class MediaTracks {
    interface Captions { void show(String text, double start, double end); }
    private final MediaPlayer player;
    private final Captions captions;

    MediaTracks(MediaPlayer player, Captions captions) {
        this.player = player;
        this.captions = captions;
        player.setOnTimedTextListener((p, line) -> captions.show(line == null ? null : line.getText(), 0, 0));
        if (Build.VERSION.SDK_INT >= 28) {
            player.setOnSubtitleDataListener((p, cue) -> {
                int index = cue.getTrackIndex();
                if (selected(TrackInfo.MEDIA_TRACK_TYPE_SUBTITLE) != index) return;
                TrackInfo[] tracks = p.getTrackInfo();
                if (index < 0 || index >= tracks.length || !textTrack(tracks[index])) return;
                String text = new String(cue.getData(), StandardCharsets.UTF_8);
                double start = cue.getStartTimeUs() / 1000000.0;
                captions.show(text, start, start + cue.getDurationUs() / 1000000.0);
            });
        }
    }

    private int selected(int type) {
        try { return player.getSelectedTrack(type); }
        catch (RuntimeException unavailable) { return -1; }
    }

    private static boolean textTrack(TrackInfo track) {
        if (track.getTrackType() == TrackInfo.MEDIA_TRACK_TYPE_TIMEDTEXT) return true;
        if (Build.VERSION.SDK_INT < 28 || track.getTrackType() != TrackInfo.MEDIA_TRACK_TYPE_SUBTITLE) return false;
        // Não interpretar CEA-608/708 ou legendas gráficas como UTF-8.
        MediaFormat format = track.getFormat();
        String mime = format != null ? format.getString(MediaFormat.KEY_MIME) : null;
        return "text/vtt".equals(mime) || "application/x-subrip".equals(mime) || "text/plain".equals(mime);
    }

    void describe(JSONObject result) throws JSONException {
        JSONArray audio = new JSONArray(), subtitles = new JSONArray();
        TrackInfo[] tracks = player.getTrackInfo();
        int sound = selected(TrackInfo.MEDIA_TRACK_TYPE_AUDIO);
        int timed = selected(TrackInfo.MEDIA_TRACK_TYPE_TIMEDTEXT);
        int sub = selected(TrackInfo.MEDIA_TRACK_TYPE_SUBTITLE);
        for (int i = 0; i < tracks.length; i++) {
            TrackInfo track = tracks[i];
            boolean isAudio = track.getTrackType() == TrackInfo.MEDIA_TRACK_TYPE_AUDIO;
            if (!isAudio && !textTrack(track)) continue;
            JSONObject entry = new JSONObject().put("id", i).put("language", track.getLanguage())
                    .put("selected", isAudio ? i == sound : i == sub || i == timed);
            (isAudio ? audio : subtitles).put(entry);
        }
        result.put("audio", audio).put("subtitles", subtitles);
    }

    boolean select(String kind, int index) {
        boolean audio = "audio".equals(kind);
        if (!audio && !"subtitles".equals(kind)) return false;
        TrackInfo[] tracks = player.getTrackInfo();
        if (index < -1 || index >= tracks.length) return false;
        if (audio) {
            if (index < 0 || tracks[index].getTrackType() != TrackInfo.MEDIA_TRACK_TYPE_AUDIO) return false;
        } else {
            if (index >= 0 && !textTrack(tracks[index])) return false;
            for (int type : new int[]{TrackInfo.MEDIA_TRACK_TYPE_TIMEDTEXT, TrackInfo.MEDIA_TRACK_TYPE_SUBTITLE}) {
                int old = selected(type);
                if (old >= 0 && old != index) player.deselectTrack(old);
            }
            captions.show(null, 0, 0);
            if (index < 0) return true;
        }
        player.selectTrack(index);
        return selected(tracks[index].getTrackType()) == index;
    }
}
