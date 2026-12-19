"""Reuse the reader's dictionary in the two standalone verse readers."""


def dictionary_dialog(site):
    template = (site / 'index.html').read_text()
    start = template.index('<dialog id="lsj-dialog"')
    return template[start:template.index('</dialog>', start) + len('</dialog>')]
