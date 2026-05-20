// YouTube iframe player with native-bridged current time + seek control.
// Works on iOS/Android via react-native-webview, on web via direct iframe + postMessage.
import React, { forwardRef, useImperativeHandle, useRef, useEffect, useState } from "react";
import { View, StyleSheet, Platform } from "react-native";
import { WebView } from "react-native-webview";

export type YouTubeEmbedHandle = {
  seekTo: (seconds: number) => void;
  play: () => void;
  pause: () => void;
};

type Props = {
  videoId: string;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onReady?: (duration: number) => void;
  testID?: string;
};

export function extractYouTubeId(url: string): string | null {
  // Patterns: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID, youtube.com/shorts/ID
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{6,})/i,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{6,})/i,
    /(?:youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/i,
    /(?:youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/i,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

const buildHtml = (videoId: string) => `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
  html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}
  #player{width:100%;height:100%}
</style>
</head><body>
<div id="player"></div>
<script>
  var tag = document.createElement('script');
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(tag);
  var player, ready=false, duration=0;
  function post(msg){
    try { window.ReactNativeWebView ? window.ReactNativeWebView.postMessage(JSON.stringify(msg))
                                     : window.parent.postMessage(JSON.stringify(msg), '*'); } catch(e){}
  }
  function onYouTubeIframeAPIReady(){
    player = new YT.Player('player', {
      videoId: '${videoId}',
      playerVars: {playsinline:1, modestbranding:1, rel:0, controls:1},
      events: {
        onReady: function(e){
          ready=true; duration=e.target.getDuration()||0;
          post({type:'ready', duration: duration});
          setInterval(function(){
            if(!ready||!player||!player.getCurrentTime) return;
            try { post({type:'time', currentTime: player.getCurrentTime(), duration: player.getDuration()}); } catch(e){}
          }, 500);
        },
        onStateChange: function(e){ post({type:'state', state:e.data}); }
      }
    });
  }
  // Commands FROM react-native via injectedJavaScript
  window.__ff = {
    seek: function(s){ if(player&&player.seekTo) player.seekTo(s, true); },
    play: function(){ if(player&&player.playVideo) player.playVideo(); },
    pause: function(){ if(player&&player.pauseVideo) player.pauseVideo(); },
  };
  // Web parent: listen for postMessage commands
  window.addEventListener('message', function(ev){
    try{
      var d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      if(d && d.cmd === 'seek') window.__ff.seek(d.s);
      if(d && d.cmd === 'play') window.__ff.play();
      if(d && d.cmd === 'pause') window.__ff.pause();
    } catch(e){}
  });
</script>
</body></html>`;

export const YouTubeEmbed = forwardRef<YouTubeEmbedHandle, Props>(function YouTubeEmbed(
  { videoId, onTimeUpdate, onReady, testID },
  ref,
) {
  const webRef = useRef<WebView>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [html] = useState(() => buildHtml(videoId));

  useImperativeHandle(ref, () => ({
    seekTo: (s) => {
      if (Platform.OS === "web") {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ cmd: "seek", s }), "*");
      } else {
        webRef.current?.injectJavaScript(`window.__ff && window.__ff.seek(${s}); true;`);
      }
    },
    play: () => {
      if (Platform.OS === "web") {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ cmd: "play" }), "*");
      } else {
        webRef.current?.injectJavaScript(`window.__ff && window.__ff.play(); true;`);
      }
    },
    pause: () => {
      if (Platform.OS === "web") {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ cmd: "pause" }), "*");
      } else {
        webRef.current?.injectJavaScript(`window.__ff && window.__ff.pause(); true;`);
      }
    },
  }));

  // On web, listen for postMessage from iframe
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const handler = (ev: MessageEvent) => {
      try {
        const d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data;
        if (d?.type === "time") onTimeUpdate?.(d.currentTime || 0, d.duration || 0);
        if (d?.type === "ready") onReady?.(d.duration || 0);
      } catch {}
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onTimeUpdate, onReady]);

  if (Platform.OS === "web") {
    return (
      <View style={styles.wrap} testID={testID}>
        <iframe
          ref={iframeRef as any}
          srcDoc={html}
          style={styles.iframe as any}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID={testID}>
      <WebView
        ref={webRef}
        originWhitelist={["*"]}
        source={{ html }}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onMessage={(e) => {
          try {
            const d = JSON.parse(e.nativeEvent.data);
            if (d?.type === "time") onTimeUpdate?.(d.currentTime || 0, d.duration || 0);
            if (d?.type === "ready") onReady?.(d.duration || 0);
          } catch {}
        }}
        style={{ backgroundColor: "#000" }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" },
  iframe: { width: "100%", height: "100%", border: 0 },
});
