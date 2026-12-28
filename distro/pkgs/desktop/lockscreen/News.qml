// What waits for whoever comes back: three numbers the desktop counted
// (plasmoids/com.tlonix.notices, Waiting.qml), read again every few seconds.
// Older than two minutes they are not shown: nobody is told what may be over.
import QtCore
import QtQuick
import "words.js" as Words

Column {
    id: news
    property int waits: 0
    property int works: 0
    property int messages: 0
    readonly property bool any: waits + works + messages > 0
    property url from: StandardPaths.writableLocation(StandardPaths.RuntimeLocation) + "/tlonix-waiting.ini"
    spacing: brand.px(5)
    Brand { id: brand }

    function look() {
        kept.sync();
        const count = name => Math.max(0, Math.min(999, Math.round(Number(kept.value(name, 0))) || 0)), age = Date.now() - Number(kept.value("at", 0));
        const fresh = age > -5000 && age < 120000, before = [waits, works, messages].join();
        waits = fresh ? count("waits") : 0;
        works = fresh ? count("works") : 0;
        messages = fresh ? count("messages") : 0;
        if ([waits, works, messages].join() !== before) console.info("Tlonix locked screen: helpers waiting " + waits + ", at work " + works + ", messages " + messages);
    }
    Settings { id: kept; location: news.from }
    Timer { interval: 5000; running: true; repeat: true; triggeredOnStart: true; onTriggered: news.look() }

    component Said: Text { textFormat: Text.PlainText; color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(15) }
    Said { visible: news.waits > 0; color: brand.accent; width: news.width; wrapMode: Text.Wrap; text: Words.t("{n} helpers wait for you", { n: news.waits }) }
    Flow {
        width: news.width
        spacing: brand.px(9)
        visible: news.works + news.messages > 0
        Said { visible: news.works > 0; text: Words.t("{n} at work", { n: news.works }) }
        Said { visible: news.works > 0 && news.messages > 0; text: "·"; Accessible.ignored: true }
        Said { visible: news.messages > 0; text: Words.t("{n} messages", { n: news.messages }) }
    }
}
