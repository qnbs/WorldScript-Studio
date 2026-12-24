import QtQuick
import QtQuick.Window

Window {
    id: window

    required property var project

    width: 720
    height: 420
    visible: true
    title: "WorldScript Qt probe"
    color: "#0f172a"

    Column {
        anchors.centerIn: parent
        width: parent.width - 96
        spacing: 14

        Text {
            width: parent.width
            text: window.project.ok ? window.project.text : "This project cannot be opened"
            color: "#f8fafc"
            font.pixelSize: 30
            font.bold: true
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
        }
        Text {
            width: parent.width
            text: window.project.ok ? window.project.chapters + " chapters, " + window.project.words + " words" : window.project.text
            color: "#cbd5e1"
            font.pixelSize: 18
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
        }
        Text {
            text: "Read by the Rust core, shown by Qt Quick"
            color: "#94a3b8"
            font.pixelSize: 14
        }
    }
}
