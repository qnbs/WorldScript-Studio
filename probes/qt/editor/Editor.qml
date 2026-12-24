import QtQuick
import QtQuick.Window

Window {
    id: window

    required property string chapter

    width: 1000
    height: 720
    visible: true
    title: "WorldScript Qt editor probe"
    color: "#f8fafc"

    Flickable {
        id: view
        anchors.fill: parent
        clip: true
        contentWidth: width
        contentHeight: text.height + 96

        TextEdit {
            id: text
            objectName: "text"
            x: (view.width - width) / 2
            y: 48
            width: Math.min(620, view.width - 64)
            text: window.chapter
            textFormat: TextEdit.PlainText
            wrapMode: TextEdit.Wrap
            font.family: "serif"
            font.pixelSize: 18
            color: "#0f172a"
            focus: true
            Accessible.name: "Chapter text"
            onCursorRectangleChanged: {
                const top = y + cursorRectangle.y
                if (top < view.contentY + 40)
                    view.contentY = Math.max(0, top - 40)
                else if (top + cursorRectangle.height > view.contentY + view.height - 40)
                    view.contentY = top + cursorRectangle.height - view.height + 40
            }
        }
    }
}
