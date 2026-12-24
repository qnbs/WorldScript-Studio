// Throwaway probe, see ../README.md: types into one long chapter and measures itself. The same code runs on every system.
#include <QElapsedTimer>
#include <QFile>
#include <QGuiApplication>
#include <QImage>
#include <QInputMethodEvent>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeyEvent>
#include <QQmlApplicationEngine>
#include <QQuickItem>
#include <QQuickWindow>
#include <QSGRendererInterface>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <optional>
#include <vector>

#if defined(Q_OS_WIN)
#define NOMINMAX
#include <windows.h>
#include <psapi.h>
#elif defined(Q_OS_MACOS)
#include <mach/mach.h>
#endif

/// Memory that belongs to this program. Step 3 adds the same number up over the several processes of the Tauri app.
static double memoryMb()
{
#if defined(Q_OS_WIN)
    PROCESS_MEMORY_COUNTERS_EX info{};
    GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS *>(&info), sizeof(info));
    return double(info.PrivateUsage) / 1048576.0;
#elif defined(Q_OS_MACOS)
    task_vm_info_data_t info{};
    mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
    task_info(mach_task_self(), TASK_VM_INFO, reinterpret_cast<task_info_t>(&info), &count);
    return double(info.phys_footprint) / 1048576.0;
#else
    QFile rollup("/proc/self/smaps_rollup");
    if (!rollup.open(QIODevice::ReadOnly))
        return 0;
    for (const QByteArray &line : rollup.readAll().split('\n'))
        if (line.startsWith("Pss:"))
            return line.mid(4).simplified().split(' ').first().toDouble() / 1024.0;
    return 0;
#endif
}

/// Waits for the picture that contains a change: only a frame that began after the change counts.
class FrameClock
{
public:
    explicit FrameClock(QQuickWindow *window)
    {
        QObject::connect(window, &QQuickWindow::beforeSynchronizing, window,
                         [this] { if (state == Changed) state = Drawing; }, Qt::DirectConnection);
        QObject::connect(window, &QQuickWindow::frameSwapped, window,
                         [this] { if (state == Drawing) { doneAt = clock.nsecsElapsed(); state = Shown; } }, Qt::DirectConnection);
    }

    /// Milliseconds from the start of `change` to its finished frame, or -1 after two seconds without one.
    template <typename Change>
    double measure(Change change)
    {
        clock.start();
        state = Changed;
        change();
        while (state != Shown && clock.elapsed() < 2000)
            QCoreApplication::processEvents(QEventLoop::AllEvents, 1);
        return state == Shown ? double(doneAt) / 1e6 : -1;
    }

private:
    enum State { Idle, Changed, Drawing, Shown };
    QElapsedTimer clock;
    std::atomic<int> state{Idle};
    std::atomic<qint64> doneAt{0};
};

static void settle(int ms)
{
    QElapsedTimer timer;
    timer.start();
    while (timer.elapsed() < ms)
        QCoreApplication::processEvents(QEventLoop::AllEvents, 5);
}

static void typeKey(QQuickWindow *window, const QString &text)
{
    QKeyEvent press(QEvent::KeyPress, 0, Qt::NoModifier, text);
    QCoreApplication::sendEvent(window, &press);
    QKeyEvent release(QEvent::KeyRelease, 0, Qt::NoModifier, text);
    QCoreApplication::sendEvent(window, &release);
}

/// What a dead key or an input method does: show an unfinished character, then replace it.
static void compose(QQuickItem *editor, const QString &unfinished, const QString &finished)
{
    QInputMethodEvent draft(unfinished, {});
    QCoreApplication::sendEvent(editor, &draft);
    QInputMethodEvent commit;
    commit.setCommitString(finished);
    QCoreApplication::sendEvent(editor, &commit);
}

static QJsonObject summary(std::vector<double> times)
{
    std::sort(times.begin(), times.end());
    const auto at = [&](double share) { return times[std::size_t(share * double(times.size() - 1))]; };
    return {{"median", at(0.5)}, {"p95", at(0.95)}, {"max", times.back()}, {"keys", int(times.size())}};
}

static int fail(const char *reason)
{
    std::fprintf(stderr, "failed: %s\n", reason);
    return 1;
}

static std::optional<QString> readChapter(const QString &path)
{
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly))
        return std::nullopt;
    return QString::fromUtf8(file.readAll());
}

/// Types at three places of the chapter, with letters a German keyboard has as keys. Nothing if a letter never appeared.
static std::optional<QJsonObject> typeInPlaces(QQuickWindow *window, QQuickItem *editor, FrameClock &frames, QString &expected)
{
    const QString keys = QStringLiteral("Größe über Äcker, süße Öfen ");
    const double length = double(expected.size());
    const std::pair<const char *, double> places[] = {{"end", 1.0}, {"middle", 0.5}, {"start", 0.0}};
    QJsonObject typing;
    for (const auto &[name, share] : places) {
        int position = int(share * length);
        editor->setProperty("cursorPosition", position);
        settle(300);
        std::vector<double> times;
        for (int i = 0; i < 84; ++i) {
            const QString letter = keys.mid(i % keys.size(), 1);
            const double time = frames.measure([&] { typeKey(window, letter); });
            if (time < 0)
                return std::nullopt;
            times.push_back(time);
            expected.insert(position++, letter);
            settle(25);
        }
        typing[name] = summary(times);
    }
    return typing;
}

static void composeLetters(QQuickItem *editor, QString &expected)
{
    for (const QString &letter : {QStringLiteral("ä"), QStringLiteral("Ü"), QStringLiteral("é"), QStringLiteral("ñ")}) {
        const int position = editor->property("cursorPosition").toInt();
        compose(editor, QStringLiteral("´"), letter);
        expected.insert(position, letter);
    }
}

static int measureTyping(QQuickWindow *window, const QString &chapter, const QString &picture, double memoryEmpty)
{
    auto *editor = window ? window->findChild<QQuickItem *>("text") : nullptr;
    if (!editor)
        return fail("no text field");
    FrameClock frames(window);
    if (frames.measure([&] { window->update(); }) < 0)
        return fail("no first frame");
    // The caller takes the time from starting the process to this line.
    std::printf("first-frame\n");
    std::fflush(stdout);
    window->requestActivate();
    editor->forceActiveFocus();
    settle(1000);
    const double memoryLoaded = memoryMb();

    QString expected = chapter;
    const std::optional<QJsonObject> typing = typeInPlaces(window, editor, frames, expected);
    if (!typing)
        return fail("a typed character never appeared");
    composeLetters(editor, expected);
    settle(300);
    const bool textIsExact = editor->property("text").toString() == expected;
    if (!window->grabWindow().save(picture))
        return fail("no picture");

    const QJsonObject result{{"qt", qVersion()},
                             {"platform", QGuiApplication::platformName()},
                             {"graphics", int(window->rendererInterface()->graphicsApi())},
                             {"words", int(chapter.split(QChar(' '), Qt::SkipEmptyParts).size())},
                             {"typingMs", *typing},
                             {"textIsExact", textIsExact},
                             {"memoryMb", QJsonObject{{"empty", memoryEmpty}, {"loaded", memoryLoaded}, {"typed", memoryMb()}}}};
    std::printf("%s\n", QJsonDocument(result).toJson(QJsonDocument::Compact).constData());
    window->close();
    return 0;
}

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    const QStringList args = app.arguments();
    // Without arguments the window stays open for trying it out, with the chapter that lies beside the program.
    const QString path = args.value(1, QCoreApplication::applicationDirPath() + "/../chapter.txt");
    const std::optional<QString> chapter = readChapter(path);
    if (!chapter)
        return fail("usage: qt-editor-probe [<chapter.txt> [<picture.png>]]");
    const double memoryEmpty = memoryMb();

    QQmlApplicationEngine engine;
    engine.setInitialProperties({{"chapter", *chapter}});
    engine.loadFromModule("Probe", "Editor");
    if (engine.rootObjects().isEmpty())
        return fail("the window did not load");
    auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().constFirst());
    if (args.size() < 3)
        return app.exec();
    return measureTyping(window, *chapter, args[2], memoryEmpty);
}
