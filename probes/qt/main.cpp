// Throwaway probe, see README.md: one window, one call into the Rust core, a clean exit.
#include "core.h"

#include <QFile>
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QVariantMap>
#include <cstdio>

static_assert(sizeof(ProbeSummary) == 280, "core.h and core/src/lib.rs disagree");

static QVariantMap readProject(const QString &path)
{
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly))
        return {{"ok", false}, {"text", file.errorString()}};
    const QByteArray bytes = file.readAll();
    ProbeSummary summary{};
    if (!probe_read_project(reinterpret_cast<const std::uint8_t *>(bytes.constData()), std::size_t(bytes.size()), &summary))
        return {{"ok", false}, {"text", "The Rust core was not reached."}};
    return {{"ok", summary.ok},
            {"schemaVersion", summary.schema_version},
            {"chapters", summary.chapters},
            {"words", qulonglong(summary.words)},
            {"text", QString::fromUtf8(summary.text)}};
}

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    if (argc != 2) {
        std::fputs("usage: qt-probe <project.json>\n", stderr);
        return 2;
    }
    const QVariantMap project = readProject(app.arguments().at(1));
    std::printf("core: ok=%d text=%s\n", project["ok"].toBool(), qPrintable(project["text"].toString()));
    std::fflush(stdout);

    QQmlApplicationEngine engine;
    engine.setInitialProperties({{"project", project}});
    engine.load(QUrl("qrc:/Main.qml"));
    if (engine.rootObjects().isEmpty())
        return 1;
    const int code = app.exec();
    std::printf("closed: %d\n", code);
    return code;
}
